import api, { route } from '@forge/api';
import {
  mergeJiraIssuesIntoState,
  type CertGateProjectState,
  type JiraRawIssue,
  type JiraSyncMeta
} from '../engine';

const JIRA_SEARCH_FIELDS = [
  'summary',
  'labels',
  'description',
  'status',
  'fixVersions',
  'updated'
];

const MAX_PAGES = 4;
const PAGE_SIZE = 50;

interface JqlSearchResponse {
  issues?: JiraRawIssue[];
  nextPageToken?: string;
  isLast?: boolean;
}

export function escapeJqlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function queryJiraByJql(jql: string): Promise<{
  ok: boolean;
  status: number;
  issues: JiraRawIssue[];
  errorText?: string;
}> {
  const issues: JiraRawIssue[] = [];
  let nextPageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body: Record<string, unknown> = {
      jql,
      maxResults: PAGE_SIZE,
      fields: JIRA_SEARCH_FIELDS
    };
    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }

    const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        issues: [],
        errorText
      };
    }

    const data = (await response.json()) as JqlSearchResponse;
    if (Array.isArray(data.issues)) {
      issues.push(...data.issues);
    }

    if (!data.nextPageToken || data.isLast) {
      break;
    }
    nextPageToken = data.nextPageToken;
  }

  return {
    ok: true,
    status: 200,
    issues
  };
}

/**
 * Fetches live Jira Cloud issues for a project/Fix Version via `asApp().requestJira`
 * (`POST /rest/api/3/search/jql`) and deterministically merges them with Forge KVS state.
 * Falls back cleanly to KVS-only state if Jira returns an error or no Fix Version exists yet.
 */
export async function syncProjectStateWithJira(params: {
  projectKey: string;
  fixVersion: string;
  kvsState: CertGateProjectState;
}): Promise<{ state: CertGateProjectState; syncMeta: JiraSyncMeta }> {
  const projectKey = params.projectKey.trim().toUpperCase();
  const fixVersion = params.fixVersion.trim() || params.kvsState.fixVersion;

  try {
    const exactJql = `project = "${escapeJqlString(projectKey)}" AND fixVersion = "${escapeJqlString(fixVersion)}" ORDER BY key ASC`;
    const exactResult = await queryJiraByJql(exactJql);

    if (exactResult.ok && exactResult.issues.length > 0) {
      return mergeJiraIssuesIntoState({
        kvsState: params.kvsState,
        liveIssues: exactResult.issues,
        fixVersion,
        mode: 'LIVE_FIX_VERSION'
      });
    }

    // If Fix Version doesn't exist in Jira yet (HTTP 400) or returned 0 issues, scan tagged
    // project issues so newly created tickets with CertGate labels/budget tags sync automatically.
    if (exactResult.ok || exactResult.status === 400) {
      const projectJql = `project = "${escapeJqlString(projectKey)}" ORDER BY key ASC`;
      const projectResult = await queryJiraByJql(projectJql);
      if (projectResult.ok) {
        return mergeJiraIssuesIntoState({
          kvsState: params.kvsState,
          liveIssues: projectResult.issues,
          fixVersion,
          mode: 'LIVE_PROJECT_FALLBACK',
          filterUntaggedLiveIssues: true,
          warning: exactResult.ok
            ? undefined
            : `Fix Version "${fixVersion}" not yet defined in Jira project ${projectKey}; synced CertGate-tagged project issues.`
        });
      }
      return mergeJiraIssuesIntoState({
        kvsState: params.kvsState,
        liveIssues: [],
        fixVersion,
        mode: 'KVS_FALLBACK',
        warning: `Jira JQL query returned HTTP ${projectResult.status}; using Forge KVS state.`
      });
    }

    return mergeJiraIssuesIntoState({
      kvsState: params.kvsState,
      liveIssues: [],
      fixVersion,
      mode: 'KVS_FALLBACK',
      warning: `Jira JQL query returned HTTP ${exactResult.status}; using Forge KVS state.`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return mergeJiraIssuesIntoState({
      kvsState: params.kvsState,
      liveIssues: [],
      fixVersion,
      mode: 'KVS_FALLBACK',
      warning: `Jira live sync unavailable (${message}); using Forge KVS state.`
    });
  }
}
