import { sha256Canonical } from './digest';
import {
  ALL_PLATFORMS,
  type BudgetMetricReport,
  type GateVerdict,
  type MetricStatus,
  type MilestoneBudgetAuditInput,
  type MilestoneBudgetAuditResult,
  type PlatformBudgetAudit,
  type PlatformBudgetCap,
  type PlatformId,
  type TicketBudgetEntry
} from './types';

export const PLATFORM_BUDGET_CAPS: Readonly<Record<PlatformId, PlatformBudgetCap>> = {
  PS5: {
    platform: 'PS5',
    displayName: 'PlayStation 5 (TRC)',
    vramCapMb: 10500,
    ramCapMb: 6000,
    unifiedMemoryCapMb: 12800,
    otaPackageCapMb: 102400,
    shaderVariantCap: 50000,
    warnThresholdRatio: 0.85,
    notes: '12.5 GB (12,800 MB) usable unified GDDR6 game pool on base PS5 (~3.5 GB OS reserve) with conservative VRAM/RAM sub-pool caps.'
  },
  XBOX_SERIES: {
    platform: 'XBOX_SERIES',
    displayName: 'Xbox Series S|X (XR Parity)',
    vramCapMb: 5750,
    ramCapMb: 3500,
    unifiedMemoryCapMb: 8000,
    otaPackageCapMb: 102400,
    shaderVariantCap: 50000,
    warnThresholdRatio: 0.85,
    notes: 'Bounded by Xbox Series S 8 GB usable unified pool (~5.75 GB fast VRAM + standard pool) for XR parity compliance.'
  },
  SWITCH: {
    platform: 'SWITCH',
    displayName: 'Nintendo Switch (Lotcheck)',
    vramCapMb: 2400,
    ramCapMb: 2048,
    unifiedMemoryCapMb: 3200,
    otaPackageCapMb: 16384,
    shaderVariantCap: 15000,
    warnThresholdRatio: 0.85,
    notes: '3.2 GB combined unified app memory ceiling (~0.8 GB Horizon OS reserve) & 16 GB cartridge size tier.'
  },
  IOS: {
    platform: 'IOS',
    displayName: 'iOS App Store (200 MB Cellular OTA)',
    vramCapMb: 2048,
    ramCapMb: 2048,
    otaPackageCapMb: 200,
    shaderVariantCap: 10000,
    warnThresholdRatio: 0.85,
    notes: "Apple default 200 MB cellular OTA prompt threshold ('Ask If Over 200 MB', mobile UA conversion cliff) & baseline iOS Jetsam ceiling."
  },
  STEAM_DECK: {
    platform: 'STEAM_DECK',
    displayName: 'Steam Deck Verified (SteamOS)',
    vramCapMb: 10000,
    ramCapMb: 10000,
    unifiedMemoryCapMb: 14000,
    otaPackageCapMb: 65536,
    shaderVariantCap: 35000,
    warnThresholdRatio: 0.85,
    notes: '14 GB usable unified LPDDR5 APU pool (~2 GB SteamOS/Proton reserve) & shader pre-cache stability ceiling.'
  }
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function assertFiniteNumber(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid numeric value for ${fieldName}: ${String(value)}`);
  }
  return value;
}

export function normalizePlatforms(platforms: readonly string[] | undefined): PlatformId[] {
  if (!platforms || platforms.length === 0) {
    return [...ALL_PLATFORMS];
  }
  const seen = new Set<PlatformId>();
  const normalized: PlatformId[] = [];
  for (const raw of platforms) {
    const upper = raw.trim().toUpperCase() as PlatformId;
    if (!Object.prototype.hasOwnProperty.call(PLATFORM_BUDGET_CAPS, upper)) {
      throw new Error(
        `Unsupported platform "${raw}". Allowed: ${ALL_PLATFORMS.join(', ')}`
      );
    }
    if (!seen.has(upper)) {
      seen.add(upper);
      normalized.push(upper);
    }
  }
  return normalized;
}

function evaluateMetric(params: {
  metric: BudgetMetricReport['metric'];
  label: string;
  unit: BudgetMetricReport['unit'];
  baseline: number;
  hardCap: number;
  warnThresholdRatio: number;
  tickets: TicketBudgetEntry[];
  selector: (ticket: TicketBudgetEntry) => number;
  projectedOverride?: number;
}): BudgetMetricReport {
  const baseline = assertFiniteNumber(params.baseline, params.metric);
  let deltaTotal = 0;
  const positiveContributors: Array<{ issueKey: string; summary: string; delta: number }> = [];

  for (const ticket of params.tickets) {
    const delta = assertFiniteNumber(params.selector(ticket), `${ticket.issueKey}.${params.metric}`);
    deltaTotal += delta;
    if (delta > 0) {
      positiveContributors.push({
        issueKey: ticket.issueKey,
        summary: ticket.summary,
        delta: round2(delta)
      });
    }
  }

  positiveContributors.sort((a, b) => {
    if (b.delta !== a.delta) return b.delta - a.delta;
    return a.issueKey.localeCompare(b.issueKey);
  });

  const projectedTotal =
    params.projectedOverride !== undefined
      ? round2(Math.max(0, params.projectedOverride))
      : round2(Math.max(0, baseline + deltaTotal));
  const headroom = round2(params.hardCap - projectedTotal);
  const rawRatio = params.hardCap > 0 ? projectedTotal / params.hardCap : 0;
  const utilizationRatio = round2(rawRatio);

  let status: MetricStatus = 'PASS';
  if (projectedTotal > params.hardCap) {
    status = 'FAIL';
  } else if (rawRatio >= params.warnThresholdRatio) {
    status = 'WARN';
  }

  return {
    metric: params.metric,
    label: params.label,
    unit: params.unit,
    baseline: round2(baseline),
    deltaTotal: round2(deltaTotal),
    projectedTotal,
    hardCap: params.hardCap,
    headroom,
    utilizationRatio,
    status,
    topOffenders: positiveContributors.slice(0, 5)
  };
}

function combineVerdict(statuses: readonly MetricStatus[]): GateVerdict {
  if (statuses.includes('FAIL')) return 'CERT_REJECT_RISK';
  if (statuses.includes('WARN')) return 'CERT_WARN';
  return 'CERT_PASS';
}

export function auditMilestoneBudgets(
  input: MilestoneBudgetAuditInput
): MilestoneBudgetAuditResult {
  const platforms = normalizePlatforms(input.targetPlatforms);
  const matchingTickets = input.tickets
    .filter((t) => t.fixVersion === input.fixVersion)
    .sort((a, b) => a.issueKey.localeCompare(b.issueKey));

  const platformAudits: PlatformBudgetAudit[] = platforms.map((platformId) => {
    const cap = PLATFORM_BUDGET_CAPS[platformId];
    const applicableTickets = matchingTickets.filter(
      (ticket) =>
        !ticket.targetPlatforms ||
        ticket.targetPlatforms.length === 0 ||
        ticket.targetPlatforms.includes(platformId)
    );

    const vramMetric = evaluateMetric({
      metric: 'vramMb',
      label: 'VRAM Budget',
      unit: 'MB',
      baseline: input.baseline.baseVramMb,
      hardCap: cap.vramCapMb,
      warnThresholdRatio: cap.warnThresholdRatio,
      tickets: applicableTickets,
      selector: (t) => t.vramDeltaMb
    });

    const ramMetric = evaluateMetric({
      metric: 'ramMb',
      label: 'System RAM Budget',
      unit: 'MB',
      baseline: input.baseline.baseRamMb,
      hardCap: cap.ramCapMb,
      warnThresholdRatio: cap.warnThresholdRatio,
      tickets: applicableTickets,
      selector: (t) => t.ramDeltaMb
    });

    const metrics: BudgetMetricReport[] = [
      vramMetric,
      ramMetric,
      ...(cap.unifiedMemoryCapMb !== undefined
        ? [
            evaluateMetric({
              metric: 'unifiedMemoryMb',
              label: 'Unified Memory (VRAM + RAM)',
              unit: 'MB',
              baseline: input.baseline.baseVramMb + input.baseline.baseRamMb,
              hardCap: cap.unifiedMemoryCapMb,
              warnThresholdRatio: cap.warnThresholdRatio,
              tickets: applicableTickets,
              selector: (t) => t.vramDeltaMb + t.ramDeltaMb,
              // Conservation invariant: physical unified usage is always clamped VRAM + clamped RAM
              projectedOverride: vramMetric.projectedTotal + ramMetric.projectedTotal
            })
          ]
        : []),
      evaluateMetric({
        metric: 'packageSizeMb',
        label: 'OTA / Package Size',
        unit: 'MB',
        baseline: input.baseline.basePackageSizeMb,
        hardCap: cap.otaPackageCapMb,
        warnThresholdRatio: cap.warnThresholdRatio,
        tickets: applicableTickets,
        selector: (t) => t.packageSizeDeltaMb
      }),
      evaluateMetric({
        metric: 'shaderVariants',
        label: 'Shader Variant Count',
        unit: 'variants',
        baseline: input.baseline.baseShaderVariants,
        hardCap: cap.shaderVariantCap,
        warnThresholdRatio: cap.warnThresholdRatio,
        tickets: applicableTickets,
        selector: (t) => t.shaderVariantDelta
      })
    ];

    const breachedMetrics = metrics.filter((m) => m.status === 'FAIL').map((m) => m.metric);
    const warnedMetrics = metrics.filter((m) => m.status === 'WARN').map((m) => m.metric);

    return {
      platform: platformId,
      displayName: cap.displayName,
      verdict: combineVerdict(metrics.map((m) => m.status)),
      metrics,
      breachedMetrics,
      warnedMetrics
    };
  });

  const overallVerdict: GateVerdict = platformAudits.some(
    (p) => p.verdict === 'CERT_REJECT_RISK'
  )
    ? 'CERT_REJECT_RISK'
    : platformAudits.some((p) => p.verdict === 'CERT_WARN')
      ? 'CERT_WARN'
      : 'CERT_PASS';

  const offenderScore = (t: TicketBudgetEntry): number =>
    Math.max(0, t.vramDeltaMb) +
    Math.max(0, t.ramDeltaMb) +
    Math.max(0, t.packageSizeDeltaMb) * 5 +
    Math.max(0, t.shaderVariantDelta) * 0.05;

  // Exclude pure optimization tickets (score <= 0) and scope offenders to requested targetPlatforms
  const requestedPlatformSet = new Set(platforms);
  const topOffenderSummary = matchingTickets
    .filter(
      (t) =>
        (!t.targetPlatforms ||
          t.targetPlatforms.length === 0 ||
          t.targetPlatforms.some((p) => requestedPlatformSet.has(p))) &&
        offenderScore(t) > 0
    )
    .sort((a, b) => {
      const scoreDiff = offenderScore(b) - offenderScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return a.issueKey.localeCompare(b.issueKey);
    })
    .slice(0, 5)
    .map((t) => ({
      issueKey: t.issueKey,
      summary: t.summary,
      vramDeltaMb: round2(t.vramDeltaMb),
      ramDeltaMb: round2(t.ramDeltaMb),
      packageSizeDeltaMb: round2(t.packageSizeDeltaMb),
      shaderVariantDelta: round2(t.shaderVariantDelta)
    }));

  const payloadWithoutDigest = {
    projectKey: input.projectKey,
    fixVersion: input.fixVersion,
    evaluatedTicketCount: matchingTickets.length,
    overallVerdict,
    platforms: platformAudits,
    topOffenderSummary
  };

  return {
    ...payloadWithoutDigest,
    auditDigest: sha256Canonical(payloadWithoutDigest)
  };
}
