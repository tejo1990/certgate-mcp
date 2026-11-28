import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Code,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface DashboardPayload {
  state: {
    projectKey: string;
    fixVersion: string;
    seededDemo: boolean;
    waivers: Array<{
      waiverId: string;
      ruleId: string;
      approverAccountId: string;
      rationale: string;
      recordHash: string;
    }>;
  };
  budgetAudit: {
    overallVerdict: 'CERT_PASS' | 'CERT_WARN' | 'CERT_REJECT_RISK';
    evaluatedTicketCount: number;
    auditDigest: string;
    platforms: Array<{
      platform: string;
      displayName: string;
      verdict: string;
      metrics: Array<{
        metric: string;
        label: string;
        unit: string;
        projectedTotal: number;
        hardCap: number;
        headroom: number;
        utilizationRatio: number;
        status: string;
      }>;
    }>;
    topOffenderSummary: Array<{
      issueKey: string;
      summary: string;
      vramDeltaMb: number;
      packageSizeDeltaMb: number;
      shaderVariantDelta: number;
    }>;
  };
  certAudit: {
    overallVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK';
    auditDigest: string;
    platforms: Array<{
      platform: string;
      verdict: string;
      passedRules: number;
      waivedRules: number;
      blockedRules: number;
      totalRules: number;
      readinessRatio: number;
    }>;
    blockingRules: Array<{
      ruleId: string;
      platform: string;
      authority: string;
      title: string;
      state: string;
      remediation: string;
    }>;
  };
  localeSummaries: Array<{
    issueKey: string;
    overallVerdict: string;
    criticalCount: number;
    warningCount: number;
    auditDigest: string;
  }>;
  waiverChain: {
    valid: boolean;
    checkedCount: number;
  };
  jiraSync?: {
    mode: 'LIVE_FIX_VERSION' | 'LIVE_PROJECT_FALLBACK' | 'KVS_FALLBACK';
    liveIssueCount: number;
    mergedTicketCount: number;
    warning?: string;
  };
}

function verdictAppearance(verdict: string): 'success' | 'moved' | 'removed' {
  if (verdict === 'CERT_PASS') return 'success';
  if (verdict === 'CERT_WARN') return 'moved';
  return 'removed';
}

const ProjectPageApp = () => {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = (await invoke('getProjectDashboard', {})) as DashboardPayload;
      setDashboard(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = (await invoke('seedPatch14Demo', {})) as DashboardPayload;
      setDashboard(res);
    } finally {
      setSeeding(false);
    }
  };

  if (loading || !dashboard) {
    return (
      <Stack space="space.200">
        <Spinner size="large" />
        <Text>Computing deterministic multi-platform certification matrix...</Text>
      </Stack>
    );
  }

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading size="large">
            CertGate MCP — Multi-Platform Certification Readiness ({dashboard.state.projectKey} /{' '}
            {dashboard.state.fixVersion})
          </Heading>
          <Text>
            100% Runs on Atlassian Forge · Deterministic TypeScript Engine · Zero External Egress
          </Text>
        </Stack>
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={seeding} onClick={handleSeedDemo}>
            {seeding ? 'Seeding...' : 'Seed Patch 1.4 Cert Failure Demo'}
          </Button>
          <Button appearance="subtle" onClick={() => void loadDashboard()}>
            Re-run Audit
          </Button>
        </Inline>
      </Inline>

      <Inline space="space.150">
        <Lozenge appearance={verdictAppearance(dashboard.budgetAudit.overallVerdict)} isBold>
          BUDGET: {dashboard.budgetAudit.overallVerdict}
        </Lozenge>
        <Lozenge appearance={verdictAppearance(dashboard.certAudit.overallVerdict)} isBold>
          CERT MATRIX: {dashboard.certAudit.overallVerdict}
        </Lozenge>
        <Lozenge appearance={dashboard.waiverChain.valid ? 'success' : 'removed'}>
          WAIVER CHAIN: {dashboard.waiverChain.valid ? 'SHA-256 VERIFIED' : 'TAMPERED'} (
          {dashboard.waiverChain.checkedCount})
        </Lozenge>
        {dashboard.jiraSync && (
          <Lozenge appearance={dashboard.jiraSync.mode === 'KVS_FALLBACK' ? 'default' : 'inprogress'}>
            JIRA SYNC: {dashboard.jiraSync.mode} ({dashboard.jiraSync.liveIssueCount} live)
          </Lozenge>
        )}
      </Inline>

      {dashboard.budgetAudit.evaluatedTicketCount === 0 && (
        <SectionMessage appearance="information" title="No Milestone Tickets Recorded Yet">
          <Text>
            Click &quot;Seed Patch 1.4 Cert Failure Demo&quot; above to populate realistic PS5 TRC,
            Xbox XR, Nintendo Switch VRAM, iOS 200 MB OTA, Steam Deck, and localization failure
            diagnostics in one click.
          </Text>
        </SectionMessage>
      )}

      <Stack space="space.200">
        <Heading size="medium">1. Platform Hardware &amp; OTA Budget Ceilings</Heading>
        {dashboard.budgetAudit.platforms.map((platform) => (
          <Box key={platform.platform} padding="space.150">
            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="center">
                <Strong>{platform.displayName}</Strong>
                <Lozenge appearance={verdictAppearance(platform.verdict)} isBold>
                  {platform.verdict}
                </Lozenge>
              </Inline>
              {platform.metrics.map((m) => (
                <Stack key={m.metric} space="space.050">
                  <Inline spread="space-between">
                    <Text>
                      {m.label}: {m.projectedTotal} / {m.hardCap} {m.unit} (Headroom: {m.headroom}{' '}
                      {m.unit})
                    </Text>
                    <Lozenge
                      appearance={
                        m.status === 'PASS' ? 'success' : m.status === 'WARN' ? 'moved' : 'removed'
                      }
                    >
                      {m.status} ({Math.round(m.utilizationRatio * 100)}%)
                    </Lozenge>
                  </Inline>
                  <ProgressBar
                    appearance={m.status === 'FAIL' ? 'default' : 'success'}
                    value={Math.min(1, m.utilizationRatio)}
                  />
                </Stack>
              ))}
            </Stack>
          </Box>
        ))}
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">
          2. Blocking Certification Gates ({dashboard.certAudit.blockingRules.length})
        </Heading>
        {dashboard.certAudit.blockingRules.length === 0 ? (
          <SectionMessage appearance="success" title="All Mandatory Certification Gates Cleared">
            <Text>PS5 TRC, Xbox XR, Nintendo Lotcheck, iOS, and Steam Deck gates are ready.</Text>
          </SectionMessage>
        ) : (
          dashboard.certAudit.blockingRules.map((rule) => (
            <SectionMessage
              key={rule.ruleId}
              appearance="error"
              title={`${rule.ruleId} [${rule.platform} · ${rule.authority}] — ${rule.title}`}
            >
              <Text>
                State: {rule.state} — {rule.remediation}
              </Text>
            </SectionMessage>
          ))
        )}
      </Stack>

      {dashboard.budgetAudit.topOffenderSummary.length > 0 && (
        <Stack space="space.100">
          <Heading size="medium">3. Top Offender Tickets</Heading>
          {dashboard.budgetAudit.topOffenderSummary.map((offender) => (
            <Inline key={offender.issueKey} space="space.150" alignBlock="center">
              <Strong>{offender.issueKey}</Strong>
              <Text>{offender.summary}</Text>
              <Badge>{offender.vramDeltaMb} MB VRAM</Badge>
              <Badge appearance="important">{offender.packageSizeDeltaMb} MB OTA</Badge>
            </Inline>
          ))}
        </Stack>
      )}

      {dashboard.localeSummaries.length > 0 && (
        <Stack space="space.100">
          <Heading size="medium">4. Localization Safety Audits</Heading>
          {dashboard.localeSummaries.map((loc) => (
            <Inline key={loc.issueKey} space="space.100" alignBlock="center">
              <Strong>{loc.issueKey}</Strong>
              <Lozenge appearance={verdictAppearance(loc.overallVerdict)}>
                {loc.overallVerdict}
              </Lozenge>
              <Text>
                Critical: {loc.criticalCount} · Warnings: {loc.warningCount}
              </Text>
            </Inline>
          ))}
        </Stack>
      )}

      <Stack space="space.050">
        <Strong>Deterministic SHA-256 Audit Digests</Strong>
        <Text>
          Budget Digest: <Code>{dashboard.budgetAudit.auditDigest}</Code>
        </Text>
        <Text>
          Cert Matrix Digest: <Code>{dashboard.certAudit.auditDigest}</Code>
        </Text>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectPageApp />
  </React.StrictMode>
);
