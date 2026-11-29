import type {
  CertChecklistResult,
  GateVerdict,
  MilestoneBudgetAuditResult,
  PlatformId
} from './types';

export interface PlatformSummaryCardData {
  platform: PlatformId;
  shortName: string;
  displayName: string;
  combinedVerdict: GateVerdict;
  budgetVerdict: GateVerdict;
  certVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK';
  peakMetricLabel: string;
  peakMetricSummary: string;
  peakUtilizationPercent: number;
  breachedMetricCount: number;
  passedRules: number;
  waivedRules: number;
  blockedRules: number;
  totalRules: number;
  readinessRatio: number;
}

const SHORT_NAMES: Readonly<Record<PlatformId, string>> = {
  PS5: 'PS5 (TRC)',
  XBOX_SERIES: 'Xbox S|X (XR)',
  SWITCH: 'Switch (Lotcheck)',
  IOS: 'iOS (200MB OTA)',
  STEAM_DECK: 'Steam Deck'
};

function mergeVerdicts(
  budgetVerdict: GateVerdict,
  certVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK'
): GateVerdict {
  if (budgetVerdict === 'CERT_REJECT_RISK' || certVerdict === 'CERT_REJECT_RISK') {
    return 'CERT_REJECT_RISK';
  }
  if (budgetVerdict === 'CERT_WARN') {
    return 'CERT_WARN';
  }
  return 'CERT_PASS';
}

/**
 * Builds deterministic 5-platform summary card data combining hardware/OTA budget status
 * and mandatory certification gate readiness for the Jira Project Page overview matrix.
 */
export function buildPlatformSummaryCards(
  budgetAudit: MilestoneBudgetAuditResult,
  certAudit: CertChecklistResult
): PlatformSummaryCardData[] {
  const certByPlatform = new Map(certAudit.platforms.map((p) => [p.platform, p]));

  return budgetAudit.platforms.map((bPlat) => {
    const cPlat = certByPlatform.get(bPlat.platform);
    const certVerdict = cPlat?.verdict ?? 'CERT_PASS';

    const peakMetric = [...bPlat.metrics].sort((a, b) => {
      if (b.utilizationRatio !== a.utilizationRatio) {
        return b.utilizationRatio - a.utilizationRatio;
      }
      return a.metric.localeCompare(b.metric);
    })[0];

    return {
      platform: bPlat.platform,
      shortName: SHORT_NAMES[bPlat.platform] ?? bPlat.platform,
      displayName: bPlat.displayName,
      combinedVerdict: mergeVerdicts(bPlat.verdict, certVerdict),
      budgetVerdict: bPlat.verdict,
      certVerdict,
      peakMetricLabel: peakMetric?.label ?? 'Budget',
      peakMetricSummary: peakMetric
        ? `${peakMetric.projectedTotal}/${peakMetric.hardCap} ${peakMetric.unit}`
        : 'N/A',
      peakUtilizationPercent: peakMetric ? Math.round(peakMetric.utilizationRatio * 100) : 0,
      breachedMetricCount: bPlat.breachedMetrics.length,
      passedRules: cPlat?.passedRules ?? 0,
      waivedRules: cPlat?.waivedRules ?? 0,
      blockedRules: cPlat?.blockedRules ?? 0,
      totalRules: cPlat?.totalRules ?? 0,
      readinessRatio: cPlat?.readinessRatio ?? 1
    };
  });
}
