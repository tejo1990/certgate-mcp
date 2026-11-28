import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPatch14DemoSeed,
  extractAdfContent,
  mergeJiraIssuesIntoState,
  parseJiraIssue,
  type JiraRawIssue
} from '../src/engine';

const requestJiraMock = vi.fn();
const memoryKvs = new Map<string, unknown>();

vi.mock('@forge/api', () => ({
  default: {
    asApp: () => ({
      requestJira: requestJiraMock
    })
  },
  route: (strings: TemplateStringsArray, ...values: unknown[]) =>
    strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '')
}));

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: vi.fn(async (key: string) => memoryKvs.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      memoryKvs.set(key, value);
    })
  }
}));

import { syncProjectStateWithJira } from '../src/jira/liveSync';
import {
  auditMilestoneBudgetsAction,
  evaluatePlatformCertChecklistAction
} from '../src/actions';

function makeJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

describe('Jira ADF/label parsing and deterministic KVS merge', () => {
  it('extracts text and Confluence URLs from Jira ADF link marks and inlineCard nodes', () => {
    const adfDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'VRAM: +320 MB | Shaders: +1,500' },
            {
              type: 'text',
              text: 'QA Sign-off',
              marks: [
                {
                  type: 'link',
                  attrs: { href: 'https://studio.atlassian.net/wiki/spaces/QA/pages/42/TRC' }
                }
              ]
            }
          ]
        }
      ]
    };

    const extracted = extractAdfContent(adfDoc);
    expect(extracted.text).toContain('VRAM: +320 MB');
    expect(extracted.urls).toContain('https://studio.atlassian.net/wiki/spaces/QA/pages/42/TRC');
  });

  it('parses budget labels over description values, platform scope, and cert rule statuses', () => {
    const raw: JiraRawIssue = {
      key: 'GAME-501',
      fields: {
        summary: 'Switch shadow atlas compression and Lotcheck atomic save',
        labels: [
          'vram:-200mb',
          'ota:+45mb',
          'platform:switch',
          'LOT-002',
          'TRC-R4070:FAILED'
        ],
        status: {
          name: '완료',
          statusCategory: { key: 'done' }
        },
        fixVersions: [{ name: 'Patch 1.4.0' }],
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'VRAM: +999 MB | RAM: +64 MB | Shaders: +800 | Signoff: https://studio.atlassian.net/wiki/spaces/CERT/pages/77/LOT-002'
                }
              ]
            }
          ]
        },
        updated: '2026-12-02T12:00:00.000Z'
      }
    };

    const parsed = parseJiraIssue(raw, 'Patch 1.4.0');
    expect(parsed.hasExplicitBudgetTags).toBe(true);
    // Label (-200) overrides description (+999) deterministically
    expect(parsed.ticket.vramDeltaMb).toBe(-200);
    expect(parsed.ticket.ramDeltaMb).toBe(64);
    expect(parsed.ticket.packageSizeDeltaMb).toBe(45);
    expect(parsed.ticket.shaderVariantDelta).toBe(800);
    expect(parsed.ticket.targetPlatforms).toEqual(['SWITCH']);

    const lot = parsed.ruleEvidence.find((r) => r.ruleId === 'LOT-002')!;
    expect(lot.status).toBe('VERIFIED');
    expect(lot.confluenceSignoffUrl).toBe(
      'https://studio.atlassian.net/wiki/spaces/CERT/pages/77/LOT-002'
    );

    const trc = parsed.ruleEvidence.find((r) => r.ruleId === 'TRC-R4070')!;
    expect(trc.status).toBe('FAILED');
  });

  it('merges live Jira evidence deterministically: upgrades MISSING, preserves manual KVS deltas when untagged, enforces fail-closed precedence', () => {
    const kvsState = buildPatch14DemoSeed('GAME');
    const liveIssues: JiraRawIssue[] = [
      {
        key: 'GAME-101',
        fields: {
          summary: 'Updated 4K Boss Cinematics title from Jira',
          labels: [],
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      {
        key: 'GAME-550',
        fields: {
          summary: 'Verified Nintendo Atomic Save Commit',
          labels: ['LOT-002', 'ota:+15mb'],
          status: { name: 'Done', statusCategory: { key: 'done' } },
          description: 'Signed at https://studio.atlassian.net/wiki/spaces/CERT/pages/99/LOT-002',
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      {
        key: 'GAME-551',
        fields: {
          summary: 'Regression on XR-045 soak test',
          labels: ['XR-045:FAILED'],
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      }
    ];

    const mergedForward = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues,
      fixVersion: 'Patch 1.4.0',
      mode: 'LIVE_FIX_VERSION'
    });
    const mergedReverse = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues: [...liveIssues].reverse(),
      fixVersion: 'Patch 1.4.0',
      mode: 'LIVE_FIX_VERSION'
    });

    expect(mergedForward.state).toEqual(mergedReverse.state);

    // GAME-101 had no Jira budget tags -> manual KVS delta (92 MB) preserved while summary refreshed
    const t101 = mergedForward.state.tickets.find((t) => t.issueKey === 'GAME-101')!;
    expect(t101.summary).toBe('Updated 4K Boss Cinematics title from Jira');
    expect(t101.packageSizeDeltaMb).toBe(92);

    // LOT-002 was MISSING ([]) in KVS -> upgraded to VERIFIED with Confluence URL from live Jira
    const lot002 = mergedForward.state.evidence.find((e) => e.ruleId === 'LOT-002')!;
    expect(lot002.status).toBe('VERIFIED');
    expect(lot002.jiraIssueKeys).toEqual(['GAME-550']);
    expect(lot002.confluenceSignoffUrl).toContain('/pages/99/LOT-002');

    // XR-045 was VERIFIED in KVS, FAILED in live Jira -> fail-closed FAILED wins
    const xr045 = mergedForward.state.evidence.find((e) => e.ruleId === 'XR-045')!;
    expect(xr045.status).toBe('FAILED');
    expect(xr045.jiraIssueKeys).toContain('GAME-551');
  });
});

describe('syncProjectStateWithJira (@forge/api requestJira mocked)', () => {
  beforeEach(() => {
    requestJiraMock.mockReset();
    memoryKvs.clear();
  });

  it('paginates POST /rest/api/3/search/jql via nextPageToken and flows into budget & cert actions', async () => {
    requestJiraMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [
            {
              key: 'GAME-701',
              fields: {
                summary: 'Uncompressed DLC Audio',
                labels: ['ota:+95mb', 'IOS-OTA-200:FAILED'],
                status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                fixVersions: [{ name: 'Patch 1.4.0' }]
              }
            }
          ],
          nextPageToken: 'page-2-tok',
          isLast: false
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [
            {
              key: 'GAME-702',
              fields: {
                summary: 'Steam Deck Glyph Pass',
                labels: ['SDV-001', 'SDV-002', 'SDV-003', 'SDV-004'],
                status: { name: 'Done', statusCategory: { key: 'done' } },
                fixVersions: [{ name: 'Patch 1.4.0' }]
              }
            }
          ],
          isLast: true
        })
      );

    const budgetRes = await auditMilestoneBudgetsAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      targetPlatforms: 'IOS'
    });

    expect(requestJiraMock).toHaveBeenCalledTimes(2);
    expect(requestJiraMock.mock.calls[0]?.[0]).toBe('/rest/api/3/search/jql');
    const secondPayload = JSON.parse(String(requestJiraMock.mock.calls[1]?.[1]?.body));
    expect(secondPayload.nextPageToken).toBe('page-2-tok');

    expect(budgetRes.jiraSync.mode).toBe('LIVE_FIX_VERSION');
    expect(budgetRes.jiraSync.liveIssueCount).toBe(2);
    // Empty KVS baseline 120 MB + 95 MB live Jira = 215 MB > 200 MB iOS OTA cap!
    expect(budgetRes.overallVerdict).toBe('CERT_REJECT_RISK');
    const iosOta = budgetRes.platforms[0]!.metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(iosOta.projectedTotal).toBe(215);

    // Re-mock for cert checklist call
    requestJiraMock.mockResolvedValueOnce(
      makeJsonResponse({
        issues: [
          {
            key: 'GAME-702',
            fields: {
              summary: 'Steam Deck Glyph Pass',
              labels: ['SDV-001', 'SDV-002', 'SDV-003', 'SDV-004'],
              status: { name: 'Done', statusCategory: { key: 'done' } },
              fixVersions: [{ name: 'Patch 1.4.0' }]
            }
          }
        ],
        isLast: true
      })
    );

    const certRes = await evaluatePlatformCertChecklistAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      platforms: 'STEAM_DECK'
    });
    expect(certRes.jiraSync.mode).toBe('LIVE_FIX_VERSION');
    expect(certRes.overallVerdict).toBe('CERT_PASS');
  });

  it('falls back to project-level tagged issue scan when Fix Version does not exist yet (HTTP 400)', async () => {
    requestJiraMock
      .mockResolvedValueOnce(
        makeJsonResponse({ errorMessages: ['fixVersion does not exist'] }, 400)
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [
            {
              key: 'GAME-1',
              fields: { summary: 'Untagged onboarding task', labels: [] }
            },
            {
              key: 'GAME-2',
              fields: {
                summary: 'Shader overhaul',
                labels: ['vram:+950mb', 'TRC-R4055'],
                status: { name: 'Done', statusCategory: { key: 'done' } }
              }
            }
          ],
          isLast: true
        })
      );

    const kvsState = buildPatch14DemoSeed('GAME');
    const { state, syncMeta } = await syncProjectStateWithJira({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      kvsState
    });

    expect(syncMeta.mode).toBe('LIVE_PROJECT_FALLBACK');
    expect(syncMeta.liveIssueCount).toBe(1); // Only tagged GAME-2 included, untagged GAME-1 skipped
    expect(state.tickets.some((t) => t.issueKey === 'GAME-2')).toBe(true);
    expect(state.tickets.some((t) => t.issueKey === 'GAME-1')).toBe(false);
  });

  it('falls back gracefully to Forge KVS without throwing when Jira API errors', async () => {
    requestJiraMock.mockRejectedValueOnce(new Error('Network timeout'));

    const kvsState = buildPatch14DemoSeed('GAME');
    const { state, syncMeta } = await syncProjectStateWithJira({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      kvsState
    });

    expect(syncMeta.mode).toBe('KVS_FALLBACK');
    expect(syncMeta.liveIssueCount).toBe(0);
    expect(syncMeta.warning).toContain('Network timeout');
    expect(state.tickets).toHaveLength(5);
  });
});
