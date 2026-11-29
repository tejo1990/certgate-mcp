import { normalizePlatforms } from './budgets';
import { sha256Canonical } from './digest';
import type {
  CertChecklistInput,
  CertChecklistResult,
  CertEvidenceLink,
  CertRuleDefinition,
  CertRuleEvaluation,
  CertWaiverRecord,
  PlatformCertAudit,
  PlatformId
} from './types';

export const CERT_RULE_MATRIX: readonly CertRuleDefinition[] = [
  // Sony PlayStation 5 TRC
  {
    ruleId: 'TRC-R4070',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Save Data Corruption Recovery',
    requirement:
      'Detect corrupted save files cleanly, notify user without crashing/hanging, and offer safe recovery.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'TRC-R4055',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'DualSense Disconnect & Reconnect Handling',
    requirement:
      'Pause active gameplay immediately on controller disconnection and resume cleanly upon reconnection.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'TRC-R4023',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Rest Mode / Suspend-Resume Stability',
    requirement:
      'Survive OS Rest Mode suspend/resume cycles without audio desync, network deadlock, or crash.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'TRC-R4098',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Network Drop Graceful Recovery',
    requirement:
      'Handle mid-session LAN/PSN disconnection with clear user messaging and return to safe title state.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Microsoft Xbox Series S|X XR
  {
    ruleId: 'XR-045',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Series S|X Memory Parity & Soak Stability',
    requirement:
      'Zero OOM crashes or unhandled exceptions across Series S and Series X during certification soak.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-012',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Active Profile Sign-Out & Controller Pairing Loss',
    requirement:
      'Handle active Xbox profile sign-out or controller unpairing gracefully without save loss.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-015',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Quick Resume / PLM Lifecycle Compliance',
    requirement:
      'Maintain deterministic audio, save handles, and online session recovery after Quick Resume.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-055',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Offline / Live Disconnect Handling',
    requirement:
      'Transition cleanly on Xbox Network drop with compliant user messaging and zero softlocks.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Nintendo Switch Lotcheck
  {
    ruleId: 'LOT-001',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Sleep Mode & Dock/Handheld Transition',
    requirement:
      'Seamless resolution scaling and zero crash across repeated Dock/Handheld switches and Sleep wakeups.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'LOT-002',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Atomic Save Commit & Power-Loss Warning',
    requirement:
      'All save commits use atomic fs::Commit calls and display compliant save-icon warnings.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'LOT-003',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Controller Applet on Joy-Con Disconnect',
    requirement:
      'Invoke native Controller Support Applet when active Joy-Con or Pro Controller detaches.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'LOT-004',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Age Rating, Legal & Nintendo Terminology',
    requirement:
      'Verified age-rating metadata, EULA accessibility, and strict Nintendo hardware terminology compliance.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },

  // Apple iOS App Store
  {
    ruleId: 'IOS-OTA-200',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: '200 MB Default Cellular OTA Threshold',
    requirement:
      "Keep App Store binary + initial bundle within Apple's default 200 MB cellular download prompt threshold ('Ask If Over 200 MB') to prevent mobile UA install drop-off.",
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'IOS-ATT-EULA',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: 'Privacy Manifest, ATT & Account Deletion',
    requirement:
      'PrivacyInfo.xcprivacy manifest, App Tracking Transparency prompt, EULA, and in-app account deletion verified.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'IOS-BG-001',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: 'Background Interruption & Audio Session Recovery',
    requirement:
      'Survive incoming call, lock-screen, and background suspension without AVAudioSession lockup.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Valve Steam Deck Verified
  {
    ruleId: 'SDV-001',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'Controller Glyph Parity',
    requirement:
      'Display native Steam Deck controller glyphs throughout gameplay with zero stray mouse/keyboard prompts.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-002',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: '1280x800 Legible UI Typography',
    requirement:
      'All in-game UI text remains legible (>= 12px / 9pt equivalent) at 1280x800 handheld resolution.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-003',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'Zero-Launcher Default Graphics Preset',
    requirement:
      'Launches directly into playable default graphics configuration without external mouse-only launchers.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-004',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'SteamOS Suspend-Resume Integrity',
    requirement:
      'Recovers cleanly from SteamOS power-button suspend/resume without audio crackle or shader freeze.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  }
];

export const CERT_RULE_BY_ID: ReadonlyMap<string, CertRuleDefinition> = new Map(
  CERT_RULE_MATRIX.map((rule) => [rule.ruleId, rule])
);

export function getRulesForPlatform(platform: PlatformId): CertRuleDefinition[] {
  return CERT_RULE_MATRIX.filter((rule) => rule.platform === platform);
}

function isWaiverActive(waiver: CertWaiverRecord, evaluatedAtMs: number): boolean {
  if (!waiver.expiresAt) return true;
  const expiryMs = Date.parse(waiver.expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  return expiryMs >= evaluatedAtMs;
}

function hasValidConfluenceUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https:\/\/[^\s]+/i.test(trimmed);
}

export function evaluatePlatformCertChecklist(
  input: CertChecklistInput
): CertChecklistResult {
  const platforms = normalizePlatforms(input.platforms);
  const evaluatedAtMs = input.evaluatedAt ? Date.parse(input.evaluatedAt) : Date.now();
  const safeEvaluatedAtMs = Number.isNaN(evaluatedAtMs) ? Date.now() : evaluatedAtMs;

  const evidenceByRule = new Map<string, CertEvidenceLink>();
  for (const item of input.evidence) {
    evidenceByRule.set(item.ruleId.trim().toUpperCase(), item);
  }

  const activeWaiverByRule = new Map<string, CertWaiverRecord>();
  for (const waiver of input.waivers ?? []) {
    if (
      waiver.projectKey === input.projectKey &&
      waiver.fixVersion === input.fixVersion &&
      isWaiverActive(waiver, safeEvaluatedAtMs)
    ) {
      activeWaiverByRule.set(waiver.ruleId.trim().toUpperCase(), waiver);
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
              title: rule.title,
              state: 'BLOCKED_MISSING_SIGNOFF',
              linkedIssueKeys,
              remediation: `Attach a signed Confluence QA/Legal sign-off URL for ${rule.ruleId} (${rule.title}) or log an executive waiver.`
            };
          }
        } else {
          evaluation = {
            ruleId: rule.ruleId,
            platform: rule.platform,
            authority: rule.authority,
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
      verdict: blockedRules === 0 ? 'CERT_PASS' : 'CERT_REJECT_RISK',
      totalRules: evaluations.length,
      passedRules,
      waivedRules,
      blockedRules,
      readinessRatio,
      evaluations
    });
  }

  const overallVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK' =
    blockingRules.length === 0 ? 'CERT_PASS' : 'CERT_REJECT_RISK';

  const payloadWithoutDigest = {
    projectKey: input.projectKey,
    fixVersion: input.fixVersion,
    overallVerdict,
    platforms: platformAudits,
    blockingRules
  };

  return {
    ...payloadWithoutDigest,
    auditDigest: sha256Canonical(payloadWithoutDigest)
  };
}
