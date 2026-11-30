import { CERT_RULE_BY_ID } from './certRules';
import type {
  CertEvidenceLink,
  CertEvidenceStatus,
  CertGateProjectState,
  PlatformId,
  TicketBudgetEntry
} from './types';

export interface JiraRawIssue {
  key: string;
  fields?: {
    summary?: string | null;
    labels?: string[] | null;
    description?: unknown;
    updated?: string | null;
    fixVersions?: Array<{ name?: string | null }> | null;
    status?: {
      name?: string | null;
      statusCategory?: {
        key?: string | null;
      } | null;
    } | null;
  } | null;
}

export interface JiraSyncMeta {
  mode: 'LIVE_FIX_VERSION' | 'LIVE_PROJECT_FALLBACK' | 'KVS_FALLBACK';
  authContext?: 'asUser' | 'none';
  liveIssueCount: number;
  mergedTicketCount: number;
  mergedRuleEvidenceCount: number;
  truncated?: boolean;
  warning?: string;
}

export interface ParsedMetricDeltas {
  vramDeltaMb: number | null;
  ramDeltaMb: number | null;
  packageSizeDeltaMb: number | null;
  shaderVariantDelta: number | null;
}

export interface ParsedJiraIssueData {
  ticket: TicketBudgetEntry;
  parsedMetrics: ParsedMetricDeltas;
  hasExplicitBudgetTags: boolean;
  declaredFixVersions: string[];
  ruleEvidence: Array<{
    ruleId: string;
    status: CertEvidenceStatus;
    issueKey: string;
    confluenceSignoffUrl?: string;
  }>;
}

interface AdfExtraction {
  text: string;
  urls: string[];
}

/**
 * Recursively extracts plain text and link URLs from Jira Cloud ADF (Atlassian Document Format)
 * JSON objects or legacy plain-text description strings.
 */
export function extractAdfContent(node: unknown): AdfExtraction {
  if (typeof node === 'string') {
    const urls = node.match(/https:\/\/[^\s)\]>"]+/gi) ?? [];
    return { text: node, urls };
  }
  if (!node || typeof node !== 'object') {
    return { text: '', urls: [] };
  }
  if (Array.isArray(node)) {
    const texts: string[] = [];
    const urls: string[] = [];
    for (const item of node) {
      const sub = extractAdfContent(item);
      if (sub.text) texts.push(sub.text);
      urls.push(...sub.urls);
    }
    return { text: texts.join('\n'), urls };
  }

  const record = node as Record<string, unknown>;
  const texts: string[] = [];
  const urls: string[] = [];

  if (typeof record.text === 'string') {
    texts.push(record.text);
    const inlineUrls = record.text.match(/https:\/\/[^\s)\]>"]+/gi) ?? [];
    urls.push(...inlineUrls);
  }

  if (Array.isArray(record.marks)) {
    for (const mark of record.marks) {
      if (mark && typeof mark === 'object') {
        const m = mark as { type?: unknown; attrs?: { href?: unknown } };
        if (m.type === 'link' && typeof m.attrs?.href === 'string') {
          urls.push(m.attrs.href);
        }
      }
    }
  }

  if (record.type === 'inlineCard' && record.attrs && typeof record.attrs === 'object') {
    const url = (record.attrs as { url?: unknown }).url;
    if (typeof url === 'string') {
      urls.push(url);
      texts.push(url);
    }
  }

  if (Array.isArray(record.content)) {
    const child = extractAdfContent(record.content);
    if (child.text) texts.push(child.text);
    urls.push(...child.urls);
  }

  const separator = record.type === 'paragraph' || record.type === 'doc' ? '\n' : ' ';
  return {
    text: texts.join(separator).trim(),
    urls: [...new Set(urls)]
  };
}

function parseSignedNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

const CEILING_WORD_REGEX = /^(?:cap|caps|limit|limits|ceiling|ceilings|max|maximum)$/i;
const TRAILING_CEILING_REGEX = /^\s*(?:cap|caps|limit|limits|ceiling|ceilings|max|maximum)\b/i;
const UNSUPPORTED_BYTE_UNIT_REGEX = /^(?:bytes?|b|tb|tib)$/i;

function scaleByteUnit(value: number, unit: string | undefined, allowByteUnits: boolean): number {
  if (!allowByteUnits || !unit) return value;
  const lower = unit.trim().toLowerCase();
  if (lower === 'gb' || lower === 'gib' || lower === 'g') {
    return Math.round(value * 1024 * 100) / 100;
  }
  if (lower === 'kb' || lower === 'kib' || lower === 'k') {
    return Math.round((value / 1024) * 100) / 100;
  }
  return value;
}

function extractMetricFromLabels(
  labels: readonly string[],
  keys: readonly string[],
  allowByteUnits: boolean
): number | null {
  const keyGroup = keys.join('|');
  const unitGroup = allowByteUnits ? '(gib|mib|kib|gb|mb|kb|g|m|k)?' : '(?:v|variants?)?';
  const regex = new RegExp(`^(?:${keyGroup})[:=_]([+-]?\\d+(?:\\.\\d+)?)${unitGroup}$`, 'i');
  for (const label of labels) {
    const m = regex.exec(label.trim());
    if (m?.[1]) {
      const val = parseSignedNumber(m[1]);
      if (val !== null) return scaleByteUnit(val, allowByteUnits ? m[2] : undefined, allowByteUnits);
    }
  }
  return null;
}

function extractMetricFromText(
  text: string,
  keys: readonly string[],
  allowByteUnits: boolean
): number | null {
  const keyGroup = keys.join('|');
  // Match value + optional immediately following unit/word token deterministically (no backtracking).
  const regex = new RegExp(
    `\\b(?:${keyGroup})(?:\\s+delta|\\s+size|\\s+variants?)?\\s*[:=]\\s*([+-]?\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*([a-zA-Z]+))?`,
    'gi'
  );
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (!m[1]) continue;
    const rawWord = m[2]?.trim() ?? '';
    const trailing = text.slice(regex.lastIndex);

    // Reject prose cap/limit descriptions like "PS5 VRAM: 10500 MB cap" or "iOS OTA: 200 limit"
    if (rawWord && CEILING_WORD_REGEX.test(rawWord)) {
      continue;
    }
    if (TRAILING_CEILING_REGEX.test(trailing)) {
      continue;
    }

    if (allowByteUnits) {
      if (rawWord && UNSUPPORTED_BYTE_UNIT_REGEX.test(rawWord)) {
        // Never misinterpret "512 bytes" / "512 B" / "2 TB" as MB
        continue;
      }
      const isRecognizedByteUnit = /^(?:gib|mib|kib|gb|mb|kb|g|m|k)$/i.test(rawWord);
      const val = parseSignedNumber(m[1]);
      if (val !== null) {
        return scaleByteUnit(val, isRecognizedByteUnit ? rawWord : undefined, true);
      }
    } else {
      const val = parseSignedNumber(m[1]);
      if (val !== null) {
        return val;
      }
    }
  }
  return null;
}

const PLATFORM_ALIAS_MAP: Readonly<Record<string, PlatformId>> = {
  PS5: 'PS5',
  PLAYSTATION: 'PS5',
  XBOX: 'XBOX_SERIES',
  XBOX_SERIES: 'XBOX_SERIES',
  'XBOX-SERIES': 'XBOX_SERIES',
  SWITCH: 'SWITCH',
  NINTENDO: 'SWITCH',
  IOS: 'IOS',
  STEAM_DECK: 'STEAM_DECK',
  'STEAM-DECK': 'STEAM_DECK',
  STEAMDECK: 'STEAM_DECK'
};

function extractTargetPlatforms(labels: readonly string[]): PlatformId[] | undefined {
  const found = new Set<PlatformId>();
  for (const label of labels) {
    const match = /^platform[:=_]([a-z0-9_-]+)$/i.exec(label.trim());
    if (match?.[1]) {
      const mapped = PLATFORM_ALIAS_MAP[match[1].toUpperCase()];
      if (mapped) found.add(mapped);
    }
  }
  return found.size > 0 ? [...found].sort() : undefined;
}

function normalizeExplicitStatus(token: string): CertEvidenceStatus | null {
  const upper = token.trim().toUpperCase();
  if (upper === 'VERIFIED' || upper === 'PASS' || upper === 'PASSED' || upper === 'DONE') {
    return 'VERIFIED';
  }
  if (upper === 'FAILED' || upper === 'FAIL' || upper === 'REJECTED' || upper === 'BLOCKED') {
    return 'FAILED';
  }
  if (upper === 'IN_PROGRESS' || upper === 'WIP' || upper === 'TESTING') {
    return 'IN_PROGRESS';
  }
  if (upper === 'MISSING' || upper === 'TODO') {
    return 'MISSING';
  }
  return null;
}

function inferStatusFromJiraIssue(issue: JiraRawIssue, labels: readonly string[]): CertEvidenceStatus {
  const hasFailedLabel = labels.some((l) =>
    /^(?:cert|qa)[:_-]?(?:fail|failed|reject|rejected|blocked)$/i.test(l.trim())
  );
  if (hasFailedLabel) return 'FAILED';

  const statusName = issue.fields?.status?.name?.trim().toLowerCase() ?? '';
  if (/\b(?:fail|failed|reject|rejected|blocked)\b/i.test(statusName)) {
    return 'FAILED';
  }

  const categoryKey = issue.fields?.status?.statusCategory?.key?.trim().toLowerCase() ?? '';
  if (categoryKey === 'done') return 'VERIFIED';
  return 'IN_PROGRESS';
}

function findConfluenceSignoffUrl(urls: readonly string[]): string | undefined {
  return urls.find((u) => /^https:\/\/[^/\s]+\.atlassian\.net\/wiki\/[^\s]+$/i.test(u.trim()));
}

/**
 * Parses a raw Jira issue into deterministic CertGate budget deltas and platform certification
 * evidence links (PS5-* / XR-* / NSW-* / IOS-* / SDV-*).
 */
export function parseJiraIssue(
  issue: JiraRawIssue,
  activeFixVersion: string
): ParsedJiraIssueData {
  const issueKey = issue.key.trim().toUpperCase();
  const summary = issue.fields?.summary?.trim() || `${issueKey} (Jira Issue)`;
  const labels = (issue.fields?.labels ?? []).filter(
    (l): l is string => typeof l === 'string' && l.trim().length > 0
  );
  const adf = extractAdfContent(issue.fields?.description);
  const combinedText = `${summary}\n${adf.text}`;

  const declaredFixVersions = (issue.fields?.fixVersions ?? [])
    .map((v) => v?.name?.trim())
    .filter((name): name is string => Boolean(name));
  const matchingVersion = declaredFixVersions.find((name) => name === activeFixVersion);
  const fixVersion = matchingVersion || activeFixVersion;

  // Deterministic priority: explicit Jira label > description/summary key-value tag (MB or GB -> MB)
  const vramFromLabel = extractMetricFromLabels(labels, ['vram'], true);
  const ramFromLabel = extractMetricFromLabels(labels, ['ram'], true);
  const otaFromLabel = extractMetricFromLabels(labels, ['ota', 'pkg', 'package', 'size'], true);
  const shaderFromLabel = extractMetricFromLabels(labels, ['shader', 'shaders'], false);

  const vramVal = vramFromLabel ?? extractMetricFromText(combinedText, ['vram'], true);
  const ramVal = ramFromLabel ?? extractMetricFromText(combinedText, ['ram'], true);
  const otaVal =
    otaFromLabel ??
    extractMetricFromText(combinedText, ['ota', 'package', 'pkg', 'package size'], true);
  const shaderVal =
    shaderFromLabel ??
    extractMetricFromText(combinedText, ['shader', 'shaders', 'shader variants'], false);

  const parsedMetrics: ParsedMetricDeltas = {
    vramDeltaMb: vramVal,
    ramDeltaMb: ramVal,
    packageSizeDeltaMb: otaVal,
    shaderVariantDelta: shaderVal
  };

  const hasExplicitBudgetTags =
    vramVal !== null || ramVal !== null || otaVal !== null || shaderVal !== null;

  const targetPlatforms = extractTargetPlatforms(labels);
  const confluenceUrl = findConfluenceSignoffUrl(adf.urls);
  const defaultStatus = inferStatusFromJiraIssue(issue, labels);

  const ruleStatusMap = new Map<string, CertEvidenceStatus>();

  // 1) Scan labels first (supports explicit `PS5-SAVE-01:FAILED`, `XR-045:VERIFIED`, or bare IDs)
  const labelRuleRegex =
    /^((?:PS5-[A-Z]+-\d+|NSW-[A-Z]+-\d+|XR-\d+|IOS-[A-Z0-9-]+|SDV-\d+))(?:[:=_]([A-Za-z_]+))?$/i;
  for (const label of labels) {
    const match = labelRuleRegex.exec(label.trim());
    if (!match?.[1]) continue;
    const ruleId = match[1].toUpperCase();
    if (!CERT_RULE_BY_ID.has(ruleId)) continue;
    const explicit = match[2] ? normalizeExplicitStatus(match[2]) : null;
    ruleStatusMap.set(ruleId, explicit ?? defaultStatus);
  }

  // 2) Scan summary/description for any known rule IDs not already set by label
  const textRuleRegex =
    /\b(PS5-[A-Z]+-\d+|NSW-[A-Z]+-\d+|XR-\d+|IOS-[A-Z0-9-]+|SDV-\d+)(?:\s*[:=]\s*(VERIFIED|PASS|PASSED|DONE|FAILED|FAIL|REJECTED|BLOCKED|IN_PROGRESS|WIP|TESTING|MISSING|TODO))?\b/gi;
  let textMatch: RegExpExecArray | null;
  while ((textMatch = textRuleRegex.exec(combinedText)) !== null) {
    const ruleId = (textMatch[1] ?? '').toUpperCase();
    if (!CERT_RULE_BY_ID.has(ruleId)) continue;
    if (ruleStatusMap.has(ruleId)) continue;
    const explicit = textMatch[2] ? normalizeExplicitStatus(textMatch[2]) : null;
    ruleStatusMap.set(ruleId, explicit ?? defaultStatus);
  }

  const certRuleEvidence: Record<string, CertEvidenceStatus> = {};
  const ruleEvidence: ParsedJiraIssueData['ruleEvidence'] = [];
  for (const [ruleId, status] of [...ruleStatusMap.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    certRuleEvidence[ruleId] = status;
    ruleEvidence.push({
      ruleId,
      status,
      issueKey,
      confluenceSignoffUrl: confluenceUrl
    });
  }

  const ticket: TicketBudgetEntry = {
    issueKey,
    summary,
    fixVersion,
    vramDeltaMb: vramVal ?? 0,
    ramDeltaMb: ramVal ?? 0,
    packageSizeDeltaMb: otaVal ?? 0,
    shaderVariantDelta: shaderVal ?? 0,
    targetPlatforms,
    certRuleEvidence: ruleEvidence.length > 0 ? certRuleEvidence : undefined,
    confluenceSignoffUrls:
      confluenceUrl && ruleEvidence.length > 0
        ? Object.fromEntries(ruleEvidence.map((r) => [r.ruleId, confluenceUrl]))
        : undefined,
    updatedAt: issue.fields?.updated?.trim() || '1970-01-01T00:00:00.000Z'
  };

  return {
    ticket,
    parsedMetrics,
    hasExplicitBudgetTags,
    declaredFixVersions,
    ruleEvidence
  };
}

const EVIDENCE_SEVERITY_RANK: Readonly<Record<CertEvidenceStatus, number>> = {
  FAILED: 3,
  IN_PROGRESS: 2,
  VERIFIED: 1,
  MISSING: 0
};

function combineRuleStatuses(statuses: readonly CertEvidenceStatus[]): CertEvidenceStatus {
  const nonMissing = statuses.filter((s) => s !== 'MISSING');
  if (nonMissing.length === 0) return 'MISSING';
  return nonMissing.reduce((worst, curr) =>
    EVIDENCE_SEVERITY_RANK[curr] > EVIDENCE_SEVERITY_RANK[worst] ? curr : worst
  );
}

/**
 * Deterministically merges live Jira issues into the stored Forge KVS project state.
 * - Live Jira issues with explicit budget tags override KVS deltas per-metric; untagged metrics
 *   preserve manual KVS UI deltas while refreshing summary/fixVersion.
 * - Live Jira cert rule evidence (PS5/XR/NSW/IOS/SDV) isolates by fixVersion, upgrades stale KVS
 *   statuses when all linked tickets are refreshed in live Jira, and otherwise applies fail-closed
 *   status precedence (FAILED > IN_PROGRESS > VERIFIED).
 */
export function mergeJiraIssuesIntoState(params: {
  kvsState: CertGateProjectState;
  liveIssues: readonly JiraRawIssue[];
  fixVersion: string;
  mode: JiraSyncMeta['mode'];
  authContext?: JiraSyncMeta['authContext'];
  truncated?: boolean;
  warning?: string;
  filterUntaggedLiveIssues?: boolean;
}): { state: CertGateProjectState; syncMeta: JiraSyncMeta } {
  const {
    kvsState,
    liveIssues,
    fixVersion,
    mode,
    authContext,
    truncated,
    warning,
    filterUntaggedLiveIssues
  } = params;

  const ticketMap = new Map<string, TicketBudgetEntry>();
  for (const kvsTicket of kvsState.tickets) {
    ticketMap.set(kvsTicket.issueKey.toUpperCase(), kvsTicket);
  }

  // Only inherit KVS evidence belonging to this Fix Version (prevents cross-milestone evidence leakage).
  const evidenceMap = new Map<string, CertEvidenceLink>();
  for (const kvsEv of kvsState.evidence) {
    if (kvsEv.fixVersion && kvsEv.fixVersion.trim() !== fixVersion) {
      continue;
    }
    evidenceMap.set(kvsEv.ruleId.toUpperCase(), {
      ...kvsEv,
      fixVersion: kvsEv.fixVersion ?? kvsState.fixVersion,
      ruleId: kvsEv.ruleId.toUpperCase(),
      jiraIssueKeys: [...kvsEv.jiraIssueKeys].sort()
    });
  }

  const liveRuleBuckets = new Map<
    string,
    { statuses: CertEvidenceStatus[]; keys: Set<string>; confluenceUrl?: string }
  >();

  let syncedIssueCount = 0;

  const sortedLive = [...liveIssues].sort((a, b) => a.key.localeCompare(b.key));
  for (const rawIssue of sortedLive) {
    const parsed = parseJiraIssue(rawIssue, fixVersion);
    const hasRelevantSignal = parsed.hasExplicitBudgetTags || parsed.ruleEvidence.length > 0;
    const existsInKvs = ticketMap.has(parsed.ticket.issueKey);

    // Prevent cross-version contamination in project-fallback mode:
    // if a Jira issue explicitly specifies Fix Versions and none match activeFixVersion, skip it.
    if (
      filterUntaggedLiveIssues &&
      parsed.declaredFixVersions.length > 0 &&
      !parsed.declaredFixVersions.includes(fixVersion)
    ) {
      continue;
    }

    if (filterUntaggedLiveIssues && !hasRelevantSignal && !existsInKvs) {
      continue;
    }

    syncedIssueCount += 1;

    // Per-metric deterministic merge: only overwrite individual budget fields explicitly tagged
    // in Jira, preserving manual Issue Panel KVS overrides for all untagged metrics.
    const existing = ticketMap.get(parsed.ticket.issueKey);
    if (existing) {
      const mergedSignoffs =
        existing.confluenceSignoffUrls || parsed.ticket.confluenceSignoffUrls
          ? {
              ...(existing.confluenceSignoffUrls ?? {}),
              ...(parsed.ticket.confluenceSignoffUrls ?? {})
            }
          : undefined;

      ticketMap.set(parsed.ticket.issueKey, {
        ...existing,
        summary: parsed.ticket.summary,
        fixVersion:
          parsed.declaredFixVersions.length > 0 ? parsed.ticket.fixVersion : existing.fixVersion,
        vramDeltaMb: parsed.parsedMetrics.vramDeltaMb ?? existing.vramDeltaMb,
        ramDeltaMb: parsed.parsedMetrics.ramDeltaMb ?? existing.ramDeltaMb,
        packageSizeDeltaMb: parsed.parsedMetrics.packageSizeDeltaMb ?? existing.packageSizeDeltaMb,
        shaderVariantDelta: parsed.parsedMetrics.shaderVariantDelta ?? existing.shaderVariantDelta,
        targetPlatforms: parsed.ticket.targetPlatforms ?? existing.targetPlatforms,
        certRuleEvidence: {
          ...(existing.certRuleEvidence ?? {}),
          ...(parsed.ticket.certRuleEvidence ?? {})
        },
        confluenceSignoffUrls: mergedSignoffs,
        updatedAt: parsed.ticket.updatedAt
      });
    } else {
      ticketMap.set(parsed.ticket.issueKey, parsed.ticket);
    }

    for (const ev of parsed.ruleEvidence) {
      let bucket = liveRuleBuckets.get(ev.ruleId);
      if (!bucket) {
        bucket = { statuses: [], keys: new Set<string>() };
        liveRuleBuckets.set(ev.ruleId, bucket);
      }
      bucket.statuses.push(ev.status);
      bucket.keys.add(ev.issueKey);
      if (!bucket.confluenceUrl && ev.confluenceSignoffUrl) {
        bucket.confluenceUrl = ev.confluenceSignoffUrl;
      }
    }
  }

  for (const [ruleId, bucket] of [...liveRuleBuckets.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const existing = evidenceMap.get(ruleId);
    const liveStatus = combineRuleStatuses(bucket.statuses);

    if (!existing || (existing.status === 'MISSING' && existing.jiraIssueKeys.length === 0)) {
      evidenceMap.set(ruleId, {
        ruleId,
        fixVersion,
        status: liveStatus,
        jiraIssueKeys: [...bucket.keys].sort(),
        confluenceSignoffUrl: bucket.confluenceUrl ?? existing?.confluenceSignoffUrl,
        notes: existing?.notes
      });
    } else {
      const mergedKeys = [...new Set([...existing.jiraIssueKeys, ...bucket.keys])].sort();
      // If every previously stored ticket for this rule was re-fetched from live Jira,
      // live Jira is authoritative (prevents resolved tickets from remaining permanently FAILED).
      const allExistingRefreshedByLive =
        existing.jiraIssueKeys.length > 0 &&
        existing.jiraIssueKeys.every((k) => bucket.keys.has(k));
      const mergedStatus = allExistingRefreshedByLive
        ? liveStatus
        : combineRuleStatuses([existing.status, liveStatus]);
      evidenceMap.set(ruleId, {
        ...existing,
        fixVersion,
        status: mergedStatus,
        jiraIssueKeys: mergedKeys,
        confluenceSignoffUrl: bucket.confluenceUrl ?? existing.confluenceSignoffUrl
      });
    }
  }

  const mergedTickets = [...ticketMap.values()].sort((a, b) =>
    a.issueKey.localeCompare(b.issueKey)
  );
  const mergedEvidence = [...evidenceMap.values()].sort((a, b) =>
    a.ruleId.localeCompare(b.ruleId)
  );

  return {
    state: {
      ...kvsState,
      fixVersion,
      tickets: mergedTickets,
      evidence: mergedEvidence
    },
    syncMeta: {
      mode,
      authContext,
      liveIssueCount: syncedIssueCount,
      mergedTicketCount: mergedTickets.length,
      mergedRuleEvidenceCount: mergedEvidence.length,
      ...(truncated ? { truncated: true } : {}),
      warning
    }
  };
}
