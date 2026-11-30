import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Code,
  Heading,
  Inline,
  Label,
  Lozenge,
  ProgressBar,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
  xcss
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface PlatformSummaryCard {
  platform: string;
  shortName: string;
  displayName: string;
  combinedVerdict: 'CERT_PASS' | 'CERT_WARN' | 'CERT_REJECT_RISK';
  budgetVerdict: 'CERT_PASS' | 'CERT_WARN' | 'CERT_REJECT_RISK';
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

interface BlockingRule {
  ruleId: string;
  platform: string;
  authority: string;
  title: string;
  state: string;
  remediation: string;
}

interface WaiverItem {
  waiverId: string;
  ruleId: string;
  approverAccountId: string;
  rationale: string;
  createdAt: string;
  expiresAt?: string;
  recordHash: string;
}

interface DashboardPayload {
  state: {
    projectKey: string;
    fixVersion: string;
    seededDemo: boolean;
    waivers: WaiverItem[];
  };
  hasProtectedKvsData?: boolean;
  platformSummaryCards: PlatformSummaryCard[];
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
      ramDeltaMb: number;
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
    blockingRules: BlockingRule[];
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
    authContext?: 'asUser' | 'none';
    liveIssueCount: number;
    mergedTicketCount: number;
    truncated?: boolean;
    warning?: string;
  };
}

interface LogWaiverUiResponse {
  status: 'WAIVER_RECORDED' | 'ERROR';
  waiver?: WaiverItem;
  dashboard?: DashboardPayload;
  error?: string;
}

const summaryCardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.150',
  width: '220px'
});

const waiverPanelStyle = xcss({
  backgroundColor: 'color.background.neutral',
  borderColor: 'color.border.bold',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200'
});

const detailCardStyle = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.150'
});

function verdictAppearance(verdict: string): 'success' | 'warning' | 'danger' {
  if (verdict === 'CERT_PASS') return 'success';
  if (verdict === 'CERT_WARN') return 'warning';
  return 'danger';
}

function formatSignedDelta(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

const ProjectPageApp = () => {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [confirmingSeedReset, setConfirmingSeedReset] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fixVersionInput, setFixVersionInput] = useState('');
  const [selectedFixVersion, setSelectedFixVersion] = useState<string | undefined>(undefined);

  const [activeWaiverRule, setActiveWaiverRule] = useState<BlockingRule | null>(null);
  const [waiverRationale, setWaiverRationale] = useState('');
  const [waiverExpiresAt, setWaiverExpiresAt] = useState('');
  const [submittingWaiver, setSubmittingWaiver] = useState(false);
  const [waiverNotice, setWaiverNotice] = useState<{
    type: 'success' | 'error';
    text: string;
    hash?: string;
  } | null>(null);

  const loadDashboard = async (requestedFixVersion?: string) => {
    setLoading(true);
    setLoadError(null);
    const targetVersion =
      requestedFixVersion !== undefined ? requestedFixVersion.trim() || undefined : selectedFixVersion;
    try {
      const res = (await invoke(
        'getProjectDashboard',
        targetVersion ? { fixVersion: targetVersion } : {}
      )) as DashboardPayload;
      setDashboard(res);
      setFixVersionInput(res.state.fixVersion);
      setSelectedFixVersion(targetVersion);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load CertGate Readiness dashboard.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const executeSeedDemo = async (confirmOverwrite: boolean) => {
    setSeeding(true);
    setConfirmingSeedReset(false);
    setLoadError(null);
    setWaiverNotice(null);
    setActiveWaiverRule(null);
    try {
      const res = (await invoke('seedPatch14Demo', { confirmOverwrite })) as DashboardPayload;
      setDashboard(res);
      setFixVersionInput(res.state.fixVersion);
      setSelectedFixVersion(undefined);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to seed Patch 1.4 demo scenario.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSeedDemo = async () => {
    const hasProtected =
      dashboard?.hasProtectedKvsData ??
      (Boolean(dashboard) && dashboard!.state.waivers.length > 0);
    if (hasProtected) {
      setConfirmingSeedReset(true);
      return;
    }
    await executeSeedDemo(false);
  };

  const openWaiverForm = (rule: BlockingRule) => {
    setActiveWaiverRule(rule);
    setWaiverRationale(
      `Producer approved ${dashboard?.state.fixVersion ?? 'milestone'} exception for ${rule.ruleId} pending next hotfix.`
    );
    setWaiverExpiresAt('');
    setWaiverNotice(null);
  };

  const handleSubmitWaiver = async () => {
    if (!dashboard || !activeWaiverRule) return;
    const trimmedRationale = waiverRationale.trim();
    if (trimmedRationale.length < 12) {
      setWaiverNotice({
        type: 'error',
        text: `Waiver rationale must be at least 12 characters (currently ${trimmedRationale.length}).`
      });
      return;
    }

    setSubmittingWaiver(true);
    setWaiverNotice(null);
    try {
      const res = (await invoke('logWaiverFromUi', {
        projectKey: dashboard.state.projectKey,
        fixVersion: dashboard.state.fixVersion,
        ruleId: activeWaiverRule.ruleId,
        rationale: trimmedRationale,
        expiresAt: waiverExpiresAt.trim() || undefined
      })) as LogWaiverUiResponse;

      if (res.status === 'WAIVER_RECORDED' && res.waiver) {
        if (res.dashboard) {
          setDashboard(res.dashboard);
        } else {
          await loadDashboard();
        }
        setActiveWaiverRule(null);
        setWaiverRationale('');
        setWaiverExpiresAt('');
        setWaiverNotice({
          type: 'success',
          text: `Recorded immutable waiver ${res.waiver.waiverId} for ${res.waiver.ruleId}.`,
          hash: res.waiver.recordHash
        });
      } else {
        setWaiverNotice({
          type: 'error',
          text: res.error || 'Failed to record certification waiver.'
        });
      }
    } catch (err) {
      setWaiverNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unexpected error while recording waiver.'
      });
    } finally {
      setSubmittingWaiver(false);
    }
  };

  if (loading) {
    return (
      <Stack space="space.200">
        <Spinner size="large" />
        <Text>Computing deterministic multi-platform certification matrix...</Text>
      </Stack>
    );
  }

  if (!dashboard) {
    return (
      <Stack space="space.200">
        <SectionMessage appearance="error" title="Unable to Load CertGate Readiness Dashboard">
          <Text>{loadError || 'Unexpected error communicating with Forge backend.'}</Text>
        </SectionMessage>
        <Button appearance="primary" onClick={() => void loadDashboard()}>
          Retry
        </Button>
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

      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="fix-version-filter">Milestone Fix Version</Label>
          <Textfield
            id="fix-version-filter"
            value={fixVersionInput}
            onChange={(e) => setFixVersionInput(e.target.value)}
            placeholder="e.g. Patch 1.4.0 or 1.0.0"
          />
        </Stack>
        <Button appearance="default" onClick={() => void loadDashboard(fixVersionInput)}>
          Switch Fix Version
        </Button>
      </Inline>

      <Inline space="space.150" shouldWrap>
        <Lozenge appearance={verdictAppearance(dashboard.budgetAudit.overallVerdict)} maxWidth="280px">
          BUDGET: {dashboard.budgetAudit.overallVerdict}
        </Lozenge>
        <Lozenge appearance={verdictAppearance(dashboard.certAudit.overallVerdict)} maxWidth="280px">
          CERT MATRIX: {dashboard.certAudit.overallVerdict}
        </Lozenge>
        <Lozenge appearance={dashboard.waiverChain.valid ? 'success' : 'danger'} maxWidth="280px">
          WAIVER CHAIN: {dashboard.waiverChain.valid ? 'SHA-256 VERIFIED' : 'TAMPERED'} (
          {dashboard.waiverChain.checkedCount})
        </Lozenge>
        {dashboard.jiraSync && (
          <Lozenge
            maxWidth="280px"
            appearance={
              dashboard.jiraSync.truncated
                ? 'warning'
                : dashboard.jiraSync.mode === 'KVS_FALLBACK'
                  ? 'neutral'
                  : 'information'
            }
          >
            JIRA SYNC: {dashboard.jiraSync.mode} ({dashboard.jiraSync.liveIssueCount} live
            {dashboard.jiraSync.truncated ? ' · TRUNCATED' : ''})
          </Lozenge>
        )}
      </Inline>

      {confirmingSeedReset && (
        <SectionMessage
          appearance="warning"
          title="Confirm Destructive Demo Reset"
          actions={[
            <SectionMessageAction
              key="confirm-seed-reset"
              onClick={() => void executeSeedDemo(true)}
            >
              Confirm Overwrite with Demo Seed
            </SectionMessageAction>,
            <SectionMessageAction
              key="cancel-seed-reset"
              onClick={() => setConfirmingSeedReset(false)}
            >
              Cancel
            </SectionMessageAction>
          ]}
        >
          <Text>
            Resetting project {dashboard.state.projectKey} to the Patch 1.4.0 demo seed will
            permanently erase existing tickets and {dashboard.state.waivers.length} signed SHA-256
            waiver record(s) stored in Forge KVS.
          </Text>
        </SectionMessage>
      )}

      {dashboard.jiraSync?.warning && (
        <SectionMessage appearance="warning" title="Jira Live Sync Notice">
          <Text>{dashboard.jiraSync.warning}</Text>
        </SectionMessage>
      )}

      {loadError && (
        <SectionMessage appearance="error" title="Action Error">
          <Text>{loadError}</Text>
        </SectionMessage>
      )}

      {dashboard.budgetAudit.evaluatedTicketCount === 0 && (
        <SectionMessage appearance="information" title="No Milestone Tickets Recorded Yet">
          <Text>
            Click &quot;Seed Patch 1.4 Cert Failure Demo&quot; above to populate realistic PS5 TRC,
            Xbox XR, Nintendo Switch VRAM, iOS 200 MB OTA, Steam Deck, and localization failure
            diagnostics in one click.
          </Text>
        </SectionMessage>
      )}

      {/* 5-Platform At-a-Glance Summary Matrix */}
      <Stack space="space.150">
        <Heading size="medium">0. Multi-Platform Executive Readiness Matrix (5 Platforms)</Heading>
        <Inline space="space.150" shouldWrap>
          {dashboard.platformSummaryCards.map((card) => (
            <Box key={card.platform} xcss={summaryCardStyle}>
              <Stack space="space.100">
                <Inline spread="space-between" alignBlock="center">
                  <Strong>{card.shortName}</Strong>
                  <Lozenge appearance={verdictAppearance(card.combinedVerdict)}>
                    {card.combinedVerdict === 'CERT_PASS'
                      ? 'PASS'
                      : card.combinedVerdict === 'CERT_WARN'
                        ? 'WARN'
                        : 'RISK'}
                  </Lozenge>
                </Inline>
                <Text>
                  Peak: {card.peakMetricSummary} ({card.peakUtilizationPercent}%)
                </Text>
                <Text>
                  Cert Gates: {card.passedRules + card.waivedRules}/{card.totalRules} ready
                  {card.waivedRules > 0 ? ` (${card.waivedRules} waived)` : ''}
                </Text>
                <ProgressBar
                  appearance={card.blockedRules === 0 ? 'success' : 'default'}
                  value={Math.min(1, Math.max(0, card.readinessRatio))}
                />
                <Inline space="space.050" shouldWrap>
                  <Lozenge appearance={verdictAppearance(card.budgetVerdict)}>
                    Budget {card.breachedMetricCount > 0 ? `(${card.breachedMetricCount} breach)` : 'OK'}
                  </Lozenge>
                  <Lozenge appearance={verdictAppearance(card.certVerdict)}>
                    {card.blockedRules > 0 ? `${card.blockedRules} blocked` : 'Cert OK'}
                  </Lozenge>
                </Inline>
              </Stack>
            </Box>
          ))}
        </Inline>
      </Stack>

      {/* Blocking Certification Gates + 1-Click SHA-256 Waiver Form */}
      <Stack space="space.150">
        <Heading size="medium">
          1. Blocking Certification Gates &amp; 1-Click SHA-256 Waivers (
          {dashboard.certAudit.blockingRules.length} blocking)
        </Heading>

        {waiverNotice && (
          <SectionMessage
            appearance={waiverNotice.type === 'success' ? 'success' : 'error'}
            title={
              waiverNotice.type === 'success'
                ? 'SHA-256 Waiver Appended to Chain'
                : 'Waiver Validation Error'
            }
          >
            <Text>{waiverNotice.text}</Text>
            {waiverNotice.hash && (
              <Text>
                Chained Record Hash: <Code>{waiverNotice.hash}</Code>
              </Text>
            )}
          </SectionMessage>
        )}

        {activeWaiverRule && (
          <Box xcss={waiverPanelStyle}>
            <Stack space="space.150">
              <Inline spread="space-between" alignBlock="center">
                <Strong>
                  Record Immutable SHA-256 Waiver — {activeWaiverRule.ruleId} (
                  {activeWaiverRule.platform} · {activeWaiverRule.title})
                </Strong>
                <Lozenge appearance="warning">HUMAN PRODUCER SIGN-OFF</Lozenge>
              </Inline>
              <Stack space="space.050">
                <Label labelFor="waiver-rationale">
                  Producer Rationale (min 12 chars · hashed into immutable chain)
                </Label>
                <Textfield
                  id="waiver-rationale"
                  value={waiverRationale}
                  onChange={(e) => setWaiverRationale(e.target.value)}
                  placeholder="Describe concrete mitigation and target hotfix milestone..."
                />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="waiver-expires">
                  Optional Expiry Timestamp (ISO-8601, e.g. 2026-12-31T23:59:59Z)
                </Label>
                <Textfield
                  id="waiver-expires"
                  value={waiverExpiresAt}
                  onChange={(e) => setWaiverExpiresAt(e.target.value)}
                  placeholder="Leave blank for milestone-scoped waiver"
                />
              </Stack>
              <Inline space="space.100">
                <Button
                  appearance="primary"
                  isDisabled={submittingWaiver}
                  onClick={() => void handleSubmitWaiver()}
                >
                  {submittingWaiver ? 'Signing SHA-256 Waiver...' : 'Sign & Append SHA-256 Waiver'}
                </Button>
                <Button
                  appearance="subtle"
                  isDisabled={submittingWaiver}
                  onClick={() => setActiveWaiverRule(null)}
                >
                  Cancel
                </Button>
              </Inline>
            </Stack>
          </Box>
        )}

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
              actions={[
                <SectionMessageAction
                  key={`waive-${rule.ruleId}`}
                  onClick={() => openWaiverForm(rule)}
                >
                  {activeWaiverRule?.ruleId === rule.ruleId
                    ? 'Waiver Form Open Above'
                    : `Log SHA-256 Waiver for ${rule.ruleId}`}
                </SectionMessageAction>
              ]}
            >
              <Text>
                State: {rule.state} — {rule.remediation}
              </Text>
            </SectionMessage>
          ))
        )}

        {dashboard.state.waivers.length > 0 && (
          <Box xcss={detailCardStyle}>
            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="center">
                <Strong>Immutable SHA-256 Waiver Audit Ledger ({dashboard.state.waivers.length})</Strong>
                <Lozenge appearance={dashboard.waiverChain.valid ? 'success' : 'danger'}>
                  {dashboard.waiverChain.valid ? 'CHAIN INTACT' : 'TAMPERED'}
                </Lozenge>
              </Inline>
              {dashboard.state.waivers.map((w) => (
                <Inline key={w.waiverId} space="space.100" alignBlock="center" shouldWrap>
                  <Lozenge appearance="information">{w.waiverId}</Lozenge>
                  <Strong>{w.ruleId}</Strong>
                  <Text>
                    by {w.approverAccountId} — {w.rationale}
                  </Text>
                  <Text>
                    <Code>{w.recordHash.slice(0, 16)}…</Code>
                  </Text>
                </Inline>
              ))}
            </Stack>
          </Box>
        )}
      </Stack>

      {/* Detailed Hardware & OTA Budget Progress Bars */}
      <Stack space="space.200">
        <Heading size="medium">2. Platform Hardware &amp; OTA Budget Ceilings</Heading>
        {dashboard.budgetAudit.platforms.map((platform) => (
          <Box key={platform.platform} xcss={detailCardStyle}>
            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="center">
                <Strong>{platform.displayName}</Strong>
                <Lozenge appearance={verdictAppearance(platform.verdict)}>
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
                        m.status === 'PASS' ? 'success' : m.status === 'WARN' ? 'warning' : 'danger'
                      }
                    >
                      {m.status} ({Math.round(m.utilizationRatio * 100)}%)
                    </Lozenge>
                  </Inline>
                  <ProgressBar
                    appearance={m.status === 'PASS' ? 'success' : 'default'}
                    value={Math.min(1, m.utilizationRatio)}
                  />
                </Stack>
              ))}
            </Stack>
          </Box>
        ))}
      </Stack>

      {dashboard.budgetAudit.topOffenderSummary.length > 0 && (
        <Stack space="space.100">
          <Heading size="medium">3. Top Offender Tickets</Heading>
          {dashboard.budgetAudit.topOffenderSummary.map((offender) => (
            <Inline key={offender.issueKey} space="space.150" alignBlock="center" shouldWrap>
              <Strong>{offender.issueKey}</Strong>
              <Text>{offender.summary}</Text>
              {offender.vramDeltaMb !== 0 && (
                <Lozenge appearance={offender.vramDeltaMb > 0 ? 'warning' : 'success'}>
                  {formatSignedDelta(offender.vramDeltaMb)} MB VRAM
                </Lozenge>
              )}
              {offender.ramDeltaMb !== 0 && (
                <Lozenge appearance={offender.ramDeltaMb > 0 ? 'warning' : 'success'}>
                  {formatSignedDelta(offender.ramDeltaMb)} MB RAM
                </Lozenge>
              )}
              {offender.packageSizeDeltaMb !== 0 && (
                <Lozenge appearance={offender.packageSizeDeltaMb > 0 ? 'danger' : 'success'}>
                  {formatSignedDelta(offender.packageSizeDeltaMb)} MB OTA
                </Lozenge>
              )}
              {offender.shaderVariantDelta !== 0 && (
                <Lozenge appearance={offender.shaderVariantDelta > 0 ? 'information' : 'success'}>
                  {formatSignedDelta(offender.shaderVariantDelta)} shaders
                </Lozenge>
              )}
            </Inline>
          ))}
        </Stack>
      )}

      {dashboard.localeSummaries.length > 0 && (
        <Stack space="space.100">
          <Heading size="medium">4. Localization Safety Audits</Heading>
          {dashboard.localeSummaries.map((loc) => (
            <Inline key={loc.issueKey} space="space.100" alignBlock="center" shouldWrap>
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
