import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface IssueCertSummary {
  projectKey: string;
  issueKey: string;
  fixVersion: string;
  ticket: {
    issueKey: string;
    summary: string;
    fixVersion: string;
    vramDeltaMb: number;
    ramDeltaMb: number;
    packageSizeDeltaMb: number;
    shaderVariantDelta: number;
  } | null;
  linkedRules: Array<{
    ruleId: string;
    status: string;
    notes?: string;
  }>;
  localeAudit: {
    overallVerdict: string;
    criticalCount: number;
    warningCount: number;
    auditDigest: string;
    violations: Array<{
      key: string;
      locale: string;
      code: string;
      severity: string;
      message: string;
    }>;
  } | null;
  milestoneBudgetVerdict: 'CERT_PASS' | 'CERT_WARN' | 'CERT_REJECT_RISK';
  breachedPlatforms: Array<{
    platform: string;
    breachedMetrics: string[];
  }>;
  jiraSync?: {
    mode: string;
    liveIssueCount: number;
    truncated?: boolean;
    warning?: string;
  };
}

function verdictAppearance(verdict: string): 'success' | 'warning' | 'danger' {
  if (verdict === 'CERT_PASS') return 'success';
  if (verdict === 'CERT_WARN') return 'warning';
  return 'danger';
}

const IssuePanelApp = () => {
  const [data, setData] = useState<IssueCertSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [vramDelta, setVramDelta] = useState('0');
  const [ramDelta, setRamDelta] = useState('0');
  const [pkgDelta, setPkgDelta] = useState('0');
  const [shaderDelta, setShaderDelta] = useState('0');

  const loadSummary = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = (await invoke('getIssueCertSummary', {})) as IssueCertSummary;
      setData(res);
      if (res.ticket) {
        setVramDelta(String(res.ticket.vramDeltaMb));
        setRamDelta(String(res.ticket.ramDeltaMb));
        setPkgDelta(String(res.ticket.packageSizeDeltaMb));
        setShaderDelta(String(res.ticket.shaderVariantDelta));
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load CertGate MCP ticket summary.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, []);

  const parseStrictDelta = (raw: string, fieldName: string): number => {
    const trimmed = raw.trim();
    if (trimmed === '') return 0;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid numeric value for ${fieldName}: "${raw}" (enter plain numbers only).`);
    }
    return parsed;
  };

  const handleSaveBudget = async () => {
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const vramNum = parseStrictDelta(vramDelta, 'VRAM Δ');
      const ramNum = parseStrictDelta(ramDelta, 'RAM Δ');
      const pkgNum = parseStrictDelta(pkgDelta, 'OTA Size Δ');
      const shaderNum = parseStrictDelta(shaderDelta, 'Shaders Δ');

      await invoke('saveIssueBudget', {
        vramDeltaMb: vramNum,
        ramDeltaMb: ramNum,
        packageSizeDeltaMb: pkgNum,
        shaderVariantDelta: shaderNum
      });
      setStatusMessage('Saved deterministic ticket budget deltas to Forge KVS.');
      await loadSummary();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save ticket budget deltas.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Stack space="space.100">
        <Spinner size="medium" />
        <Text>Loading CertGate MCP ticket diagnostics...</Text>
      </Stack>
    );
  }

  if (!data) {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="error" title="Unable to Load CertGate Diagnostics">
          <Text>{errorMessage || 'Unexpected error communicating with Forge backend.'}</Text>
        </SectionMessage>
        <Button appearance="primary" onClick={() => void loadSummary()}>
          Retry
        </Button>
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="small">
          CertGate MCP — {data.issueKey} ({data.fixVersion})
        </Heading>
        <Lozenge appearance={verdictAppearance(data.milestoneBudgetVerdict)}>
          {data.milestoneBudgetVerdict}
        </Lozenge>
      </Inline>

      {data.breachedPlatforms.length > 0 && (
        <SectionMessage appearance="error" title="Milestone Hard-Cap Breach Active">
          <Text>
            Breached platforms:{' '}
            {data.breachedPlatforms
              .map((p) => `${p.platform} (${p.breachedMetrics.join(', ')})`)
              .join(' | ')}
          </Text>
        </SectionMessage>
      )}

      {data.jiraSync?.warning && (
        <SectionMessage appearance="warning" title="Jira Live Sync Notice">
          <Text>{data.jiraSync.warning}</Text>
        </SectionMessage>
      )}

      {errorMessage && (
        <SectionMessage appearance="error" title="Input or Sync Error">
          <Text>{errorMessage}</Text>
        </SectionMessage>
      )}

      {statusMessage && (
        <SectionMessage appearance="success" title="Updated">
          <Text>{statusMessage}</Text>
        </SectionMessage>
      )}

      <Box padding="space.150">
        <Stack space="space.100">
          <Strong>Declared Asset & Shader Budget Deltas</Strong>
          <Inline space="space.150" shouldWrap>
            <Stack space="space.050">
              <Label labelFor="vram-delta">VRAM Δ (MB)</Label>
              <Textfield
                id="vram-delta"
                value={vramDelta}
                onChange={(e) => setVramDelta(e.target.value)}
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="ram-delta">RAM Δ (MB)</Label>
              <Textfield
                id="ram-delta"
                value={ramDelta}
                onChange={(e) => setRamDelta(e.target.value)}
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="pkg-delta">OTA Size Δ (MB)</Label>
              <Textfield
                id="pkg-delta"
                value={pkgDelta}
                onChange={(e) => setPkgDelta(e.target.value)}
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="shader-delta">Shaders Δ</Label>
              <Textfield
                id="shader-delta"
                value={shaderDelta}
                onChange={(e) => setShaderDelta(e.target.value)}
              />
            </Stack>
          </Inline>
          <Inline space="space.100" shouldWrap>
            <Button appearance="primary" isDisabled={saving} onClick={handleSaveBudget}>
              {saving ? 'Saving...' : 'Save Budget Delta'}
            </Button>
            <Button appearance="subtle" onClick={() => void loadSummary()}>
              Refresh
            </Button>
          </Inline>
        </Stack>
      </Box>

      <Stack space="space.100">
        <Strong>Linked Platform Cert Gates ({data.linkedRules.length})</Strong>
        {data.linkedRules.length === 0 ? (
          <Text>No PS5 / Xbox XR / Switch / iOS / Steam Deck gates linked to this ticket yet.</Text>
        ) : (
          <Inline space="space.100" shouldWrap>
            {data.linkedRules.map((rule) => (
              <Lozenge
                key={rule.ruleId}
                appearance={
                  rule.status === 'VERIFIED' || rule.status === 'WAIVED'
                    ? 'success'
                    : rule.status === 'FAILED'
                      ? 'danger'
                      : rule.status === 'MISSING_SIGNOFF' || rule.status === 'MISSING'
                        ? 'warning'
                        : 'information'
                }
              >
                {rule.ruleId}: {rule.status}
              </Lozenge>
            ))}
          </Inline>
        )}
      </Stack>

      {data.localeAudit && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Strong>Localization Placeholder & Overflow Audit</Strong>
            <Lozenge appearance={verdictAppearance(data.localeAudit.overallVerdict)}>
              {data.localeAudit.overallVerdict}
            </Lozenge>
            {data.localeAudit.criticalCount > 0 && (
              <Badge appearance="danger">{data.localeAudit.criticalCount}</Badge>
            )}
            {data.localeAudit.criticalCount === 0 && data.localeAudit.warningCount > 0 && (
              <Badge appearance="warning">{data.localeAudit.warningCount}</Badge>
            )}
          </Inline>
          {data.localeAudit.violations.slice(0, 5).map((v, idx) => (
            <Text key={`${v.key}-${v.locale}-${idx}`}>
              [{v.severity}] {v.key} ({v.locale}) — {v.code}: {v.message}
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
