import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPatch14DemoSeed,
  extractAdfContent,
  mergeJiraIssuesIntoState,
  parseJiraIssue,
  type JiraRawIssue
} from '../src/engine';

const requestJiraAsUserMock = vi.fn();
const requestJiraAsAppMock = vi.fn();
const memoryKvs = new Map<string, unknown>();

vi.mock('@forge/api', () => ({
  default: {
    asUser: () => ({
      requestJira: requestJiraAsUserMock
    }),
    asApp: () => ({
      requestJira: requestJiraAsAppMock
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

import {
  JiraAuthorizationError,
  assertJiraProjectAccess,
  syncProjectStateWithJira
} from '../src/jira/liveSync';
import {
  auditMilestoneBudgetsAction,
  evaluatePlatformCertChecklistAction
} from '../src/actions';

function makePermissionsResponse(perms: {
  browse?: boolean;
  edit?: boolean;
  admin?: boolean;
} = { browse: true, edit: true, admin: true }) {
  return makeJsonResponse({
    permissions: {
      BROWSE_PROJECTS: { havePermission: Boolean(perms.browse) },
      EDIT_ISSUES: { havePermission: Boolean(perms.edit) },
      ADMINISTER_PROJECTS: { havePermission: Boolean(perms.admin) }
    }
  });
}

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
                  attrs: { href: 'https://studio.atlassian.net/wiki/spaces/QA/pages/42/PS5' }
                }
              ]
            }
          ]
        }
      ]
    };

    const extracted = extractAdfContent(adfDoc);
    expect(extracted.text).toContain('VRAM: +320 MB');
    expect(extracted.urls).toContain('https://studio.atlassian.net/wiki/spaces/QA/pages/42/PS5');
  });

  it('parses budget labels over description values, platform scope, and cert rule statuses', () => {
    const raw: JiraRawIssue = {
      key: 'GAME-501',
      fields: {
        summary: 'Switch shadow atlas compression and atomic save',
        labels: [
          'vram:-200mb',
          'ota:+45mb',
          'platform:switch',
          'NSW-SAVE-02',
          'PS5-SAVE-01:FAILED'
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
                  text: 'VRAM: +999 MB | RAM: +64 MB | Shaders: +800 | Signoff: https://studio.atlassian.net/wiki/spaces/CERT/pages/77/NSW-SAVE-02'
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

    const nsw = parsed.ruleEvidence.find((r) => r.ruleId === 'NSW-SAVE-02')!;
    expect(nsw.status).toBe('VERIFIED');
    expect(nsw.confluenceSignoffUrl).toBe(
      'https://studio.atlassian.net/wiki/spaces/CERT/pages/77/NSW-SAVE-02'
    );

    const ps5 = parsed.ruleEvidence.find((r) => r.ruleId === 'PS5-SAVE-01')!;
    expect(ps5.status).toBe('FAILED');
  });

  it('merges live Jira evidence per-metric without clobbering manual KVS deltas and filters cross-version issues', () => {
    const kvsState = buildPatch14DemoSeed('GAME');
    const liveIssues: JiraRawIssue[] = [
      {
        // Only tagged with ota:+100mb — must preserve existing KVS vram (160), ram (110), shaders (120)!
        key: 'GAME-101',
        fields: {
          summary: 'Updated 4K Boss Cinematics title from Jira',
          labels: ['ota:+100mb'],
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      {
        key: 'GAME-550',
        fields: {
          summary: 'Verified Switch Atomic Save Commit',
          labels: ['NSW-SAVE-02', 'ota:+15mb'],
          status: { name: 'Done', statusCategory: { key: 'done' } },
          description: 'Signed at https://studio.atlassian.net/wiki/spaces/CERT/pages/99/NSW-SAVE-02',
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      {
        key: 'GAME-551',
        fields: {
          summary: 'Regression on XR-045 privilege check',
          labels: ['XR-045:FAILED'],
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      {
        // Belongs to a DIFFERENT Fix Version (Patch 1.0.0) -> must be ignored in project-fallback mode
        key: 'GAME-999',
        fields: {
          summary: 'Old Patch 1.0 asset drop',
          labels: ['vram:+9999mb', 'ota:+500mb'],
          fixVersions: [{ name: 'Patch 1.0.0' }]
        }
      }
    ];

    const mergedForward = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues,
      fixVersion: 'Patch 1.4.0',
      mode: 'LIVE_PROJECT_FALLBACK',
      filterUntaggedLiveIssues: true
    });
    const mergedReverse = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues: [...liveIssues].reverse(),
      fixVersion: 'Patch 1.4.0',
      mode: 'LIVE_PROJECT_FALLBACK',
      filterUntaggedLiveIssues: true
    });

    expect(mergedForward.state).toEqual(mergedReverse.state);

    // Per-metric merge: GAME-101 OTA updated to 100 while manual KVS VRAM/RAM/Shaders preserved!
    const t101 = mergedForward.state.tickets.find((t) => t.issueKey === 'GAME-101')!;
    expect(t101.summary).toBe('Updated 4K Boss Cinematics title from Jira');
    expect(t101.packageSizeDeltaMb).toBe(100);
    expect(t101.vramDeltaMb).toBe(160);
    expect(t101.ramDeltaMb).toBe(110);
    expect(t101.shaderVariantDelta).toBe(120);

    // Cross-version GAME-999 (Patch 1.0.0) excluded completely
    expect(mergedForward.state.tickets.some((t) => t.issueKey === 'GAME-999')).toBe(false);

    // NSW-SAVE-02 was MISSING ([]) in KVS -> upgraded to VERIFIED with Confluence URL from live Jira
    const nsw02 = mergedForward.state.evidence.find((e) => e.ruleId === 'NSW-SAVE-02')!;
    expect(nsw02.status).toBe('VERIFIED');
    expect(nsw02.jiraIssueKeys).toEqual(['GAME-550']);
    expect(nsw02.confluenceSignoffUrl).toContain('/pages/99/NSW-SAVE-02');

    // XR-045 was VERIFIED in KVS, FAILED in live Jira -> fail-closed FAILED wins
    const xr045 = mergedForward.state.evidence.find((e) => e.ruleId === 'XR-045')!;
    expect(xr045.status).toBe('FAILED');
    expect(xr045.jiraIssueKeys).toContain('GAME-551');
  });

  it('converts GB budget units to MB and upgrades stale KVS FAILED status when the same Jira ticket resolves to Done', () => {
    const kvsState = buildPatch14DemoSeed('GAME');
    const liveIssues: JiraRawIssue[] = [
      {
        key: 'GAME-103',
        fields: {
          summary: 'Cloud Save Auto-Sync fixed and verified',
          labels: ['PS5-SAVE-01', 'ram:+1.5gb'],
          description:
            'VRAM: +2 GB | Untrusted https://evil.example/r?next=https://studio.atlassian.net/wiki/spaces/FAKE/pages/1 | Signed https://studio.atlassian.net/wiki/spaces/CERT/pages/200/PS5',
          status: { name: 'Done', statusCategory: { key: 'done' } },
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      }
    ];

    const { state } = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues,
      fixVersion: 'Patch 1.4.0',
      mode: 'LIVE_FIX_VERSION'
    });

    const t103 = state.tickets.find((t) => t.issueKey === 'GAME-103')!;
    expect(t103.vramDeltaMb).toBe(2048);
    expect(t103.ramDeltaMb).toBe(1536);

    const ps5Save = state.evidence.find((e) => e.ruleId === 'PS5-SAVE-01')!;
    expect(ps5Save.status).toBe('VERIFIED');
    expect(ps5Save.confluenceSignoffUrl).toContain('/pages/200/PS5');
    expect(t103.confluenceSignoffUrls?.['PS5-SAVE-01']).toContain('/pages/200/PS5');
  });

  it('converts KB units accurately (no 1024x MB inflation), ignores bytes and prose cap descriptions, and preserves existing fixVersion on untagged fallback issues', () => {
    const raw: JiraRawIssue = {
      key: 'GAME-601',
      fields: {
        summary: 'Tiny audio cue and QA memory note',
        labels: [],
        description:
          'Reference PS5 VRAM: 10500 MB cap | iOS OTA: 200 MB limit | Actual OTA: 500 KB | VRAM: 512 KB | Header: 256 bytes | Shaders: 50000 max',
        fixVersions: [{ name: 'Patch 1.4.0' }]
      }
    };
    const parsed = parseJiraIssue(raw, 'Patch 1.4.0');
    expect(parsed.ticket.packageSizeDeltaMb).toBe(0.49);
    expect(parsed.ticket.vramDeltaMb).toBe(0.5);
    expect(parsed.ticket.shaderVariantDelta).toBe(0);

    // Prose cap followed by real delta on next line skips the cap and parses the real delta
    const proseWithDelta = parseJiraIssue(
      {
        key: 'GAME-602',
        fields: {
          summary: 'Boss lighting',
          description: 'PS5 VRAM: 10500 MB cap\nVRAM delta: +320 MB | RAM: 512 bytes',
          fixVersions: [{ name: 'Patch 1.4.0' }]
        }
      },
      'Patch 1.4.0'
    );
    expect(proseWithDelta.ticket.vramDeltaMb).toBe(320);
    expect(proseWithDelta.ticket.ramDeltaMb).toBe(0);

    // Fallback sync without Jira fixVersions preserves existing KVS ticket fixVersion
    const kvsState = buildPatch14DemoSeed('GAME');
    const merged = mergeJiraIssuesIntoState({
      kvsState,
      liveIssues: [
        {
          key: 'GAME-101',
          fields: {
            summary: 'Updated title without Jira fixVersions',
            labels: ['vram:+180mb']
          }
        }
      ],
      fixVersion: 'Patch 1.5.0',
      mode: 'LIVE_PROJECT_FALLBACK',
      filterUntaggedLiveIssues: true
    });
    const t101 = merged.state.tickets.find((t) => t.issueKey === 'GAME-101')!;
    expect(t101.fixVersion).toBe('Patch 1.4.0');
    expect(t101.vramDeltaMb).toBe(180);
  });
});

describe('syncProjectStateWithJira (@forge/api asUser-first mocked)', () => {
  beforeEach(() => {
    requestJiraAsUserMock.mockReset();
    requestJiraAsAppMock.mockReset();
    memoryKvs.clear();
  });

  it('uses api.asUser() first, verifies mypermissions, paginates POST /rest/api/3/search/jql via nextPageToken, and flows into actions', async () => {
    requestJiraAsUserMock
      .mockResolvedValueOnce(makePermissionsResponse())
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [
            {
              key: 'GAME-701',
              fields: {
                summary: 'Uncompressed DLC Audio',
                labels: ['ota:+215mb', 'IOS-OTA-200:FAILED'],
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

    expect(requestJiraAsUserMock).toHaveBeenCalledTimes(3);
    expect(requestJiraAsAppMock).not.toHaveBeenCalled();
    expect(String(requestJiraAsUserMock.mock.calls[0]?.[0])).toContain('/rest/api/3/mypermissions');
    expect(requestJiraAsUserMock.mock.calls[1]?.[0]).toBe('/rest/api/3/search/jql');
    const secondPayload = JSON.parse(String(requestJiraAsUserMock.mock.calls[2]?.[1]?.body));
    expect(secondPayload.nextPageToken).toBe('page-2-tok');

    expect(budgetRes.jiraSync.mode).toBe('LIVE_FIX_VERSION');
    expect(budgetRes.jiraSync.authContext).toBe('asUser');
    expect(budgetRes.jiraSync.liveIssueCount).toBe(2);
    // Clean empty KVS baseline 0 MB + 215 MB live Jira = 215 MB > 200 MB iOS OTA cap!
    expect(budgetRes.overallVerdict).toBe('CERT_REJECT_RISK');
    const iosOta = budgetRes.platforms[0]!.metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(iosOta.projectedTotal).toBe(215);

    requestJiraAsUserMock
      .mockResolvedValueOnce(makePermissionsResponse())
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

    const certRes = await evaluatePlatformCertChecklistAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      platforms: 'STEAM_DECK'
    });
    expect(certRes.jiraSync.mode).toBe('LIVE_FIX_VERSION');
    expect(certRes.overallVerdict).toBe('CERT_PASS');
  });

  it('fails closed without escalating to api.asApp() or leaking KVS state on HTTP 403 permission denial', async () => {
    requestJiraAsUserMock.mockResolvedValueOnce(
      makeJsonResponse({ errorMessages: ['Forbidden'] }, 403)
    );

    const kvsState = buildPatch14DemoSeed('SECRET');
    await expect(
      syncProjectStateWithJira({
        projectKey: 'SECRET',
        fixVersion: 'Patch 1.4.0',
        kvsState
      })
    ).rejects.toThrow(JiraAuthorizationError);

    expect(requestJiraAsUserMock).toHaveBeenCalledTimes(1);
    expect(requestJiraAsAppMock).not.toHaveBeenCalled();
  });

  it('uses api.asUser() exclusively (zero api.asApp() fallback) and scans tagged project issues on HTTP 400', async () => {
    requestJiraAsUserMock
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
                summary: 'Controller reconnect QA',
                labels: ['vram:+950mb', 'PS5-CTRL-02'],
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

    expect(requestJiraAsAppMock).not.toHaveBeenCalled();
    expect(syncMeta.mode).toBe('LIVE_PROJECT_FALLBACK');
    expect(syncMeta.authContext).toBe('asUser');
    expect(syncMeta.liveIssueCount).toBe(1); // Only tagged GAME-2 included, untagged GAME-1 skipped
    expect(state.tickets.some((t) => t.issueKey === 'GAME-2')).toBe(true);
    expect(state.tickets.some((t) => t.issueKey === 'GAME-1')).toBe(false);
  });

  it('falls back gracefully to Forge KVS without throwing when Jira API errors', async () => {
    requestJiraAsUserMock.mockRejectedValueOnce(new Error('Network timeout'));

    const kvsState = buildPatch14DemoSeed('GAME');
    const { state, syncMeta } = await syncProjectStateWithJira({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      kvsState
    });

    expect(syncMeta.mode).toBe('KVS_FALLBACK');
    expect(syncMeta.authContext).toBe('none');
    expect(syncMeta.liveIssueCount).toBe(0);
    expect(syncMeta.warning).toContain('Network timeout');
    expect(state.tickets).toHaveLength(5);
  });

  it('fails closed without escalating to api.asApp() or leaking KVS state on NEEDS_AUTHENTICATION_ERR', async () => {
    requestJiraAsUserMock.mockRejectedValueOnce(
      new Error('NEEDS_AUTHENTICATION_ERR: User has not granted OAuth consent')
    );

    const kvsState = buildPatch14DemoSeed('SECRET');
    await expect(
      syncProjectStateWithJira({
        projectKey: 'SECRET',
        fixVersion: 'Patch 1.4.0',
        kvsState
      })
    ).rejects.toThrow(JiraAuthorizationError);

    expect(requestJiraAsUserMock).toHaveBeenCalledTimes(1);
    expect(requestJiraAsAppMock).not.toHaveBeenCalled();
  });

  it('enforces BROWSE_PROJECTS and EDIT_ISSUES/ADMINISTER_PROJECTS via assertJiraProjectAccess', async () => {
    // 1. Read-only user: BROWSE passes, WRITE fails closed
    requestJiraAsUserMock.mockResolvedValueOnce(
      makePermissionsResponse({ browse: true, edit: false, admin: false })
    );
    await expect(assertJiraProjectAccess('GAME', 'BROWSE')).resolves.toBeUndefined();

    requestJiraAsUserMock.mockResolvedValueOnce(
      makePermissionsResponse({ browse: true, edit: false, admin: false })
    );
    await expect(assertJiraProjectAccess('GAME', 'WRITE')).rejects.toThrow(JiraAuthorizationError);

    // 2. Invisible/unauthorized project (HTTP 404 or browse=false): fails closed on BROWSE
    requestJiraAsUserMock.mockResolvedValueOnce(makeJsonResponse({}, 404));
    await expect(assertJiraProjectAccess('SECRET', 'BROWSE')).rejects.toThrow(
      JiraAuthorizationError
    );

    // 3. 100% Fail-Closed on BROWSE: HTTP 400, HTTP 500, and network errors ALL reject (no silent pass-through)
    requestJiraAsUserMock.mockResolvedValueOnce(makeJsonResponse({}, 500));
    await expect(assertJiraProjectAccess('SECRET', 'BROWSE')).rejects.toThrow(
      JiraAuthorizationError
    );

    requestJiraAsUserMock.mockRejectedValueOnce(new Error('Network timeout'));
    await expect(assertJiraProjectAccess('SECRET', 'BROWSE')).rejects.toThrow(
      JiraAuthorizationError
    );
  });

  it('marks syncMeta.truncated=true with warning when JQL pagination hits MAX_PAGES (200 issues)', async () => {
    for (let i = 1; i <= 4; i += 1) {
      requestJiraAsUserMock.mockResolvedValueOnce(
        makeJsonResponse({
          issues: [
            {
              key: `GAME-80${i}`,
              fields: {
                summary: `Batch ${i} ticket`,
                labels: ['vram:+10mb'],
                fixVersions: [{ name: 'Patch 1.4.0' }]
              }
            }
          ],
          nextPageToken: `token-after-page-${i}`,
          isLast: false
        })
      );
    }

    const kvsState = buildPatch14DemoSeed('GAME');
    const { syncMeta } = await syncProjectStateWithJira({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      kvsState
    });

    expect(requestJiraAsUserMock).toHaveBeenCalledTimes(4);
    expect(syncMeta.mode).toBe('LIVE_FIX_VERSION');
    expect(syncMeta.truncated).toBe(true);
    expect(syncMeta.warning).toContain('200-issue scan cap');
  });
});
