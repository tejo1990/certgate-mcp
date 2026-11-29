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

function isMissingUserContextError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  // Security invariant: NEVER treat NEEDS_AUTHENTICATION / OAuth consent denials as missing user context.
  // Escalating an unconsented or unauthorized caller to api.asApp() would bypass Jira browse permissions.
  if (/NEEDS_AUTHENTICATION|consent|unauthorized|forbidden|\b401\b|\b403\b/i.test(msg)) {
    return false;
  }
  return /user\s+context|offline\s+user|no\s+user\s+context|not\s+available\s+in\s+this\s+context|asUser\(\)\s+cannot\s+be\s+used/i.test(
    msg
  );
}

async function executeSearchRequest(body: Record<string, unknown>): Promise<{
  response: Awaited<ReturnType<ReturnType<typeof api.asApp>['requestJira']>>;
  authContext: 'asUser' | 'asApp_fallback';
}> {
  const init = {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };

  // Prefer api.asUser() so Jira Cloud enforces the calling user's real browse permissions.
  // Only fall back to api.asApp() when invoked outside a user-session context (NEVER on HTTP 401/403).
  if (typeof api.asUser === 'function') {
    try {
      const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, init);
      return { response, authContext: 'asUser' };
    } catch (err) {
      if (!isMissingUserContextError(err)) {
        throw err;
      }
    }
  }

  const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, init);
  return { response, authContext: 'asApp_fallback' };
}

async function queryJiraByJql(jql: string): Promise<{
  ok: boolean;
  status: number;
  authContext: 'asUser' | 'asApp_fallback';
  issues: JiraRawIssue[];
  truncated: boolean;
  errorText?: string;
}> {
  const issues: JiraRawIssue[] = [];
  let nextPageToken: string | undefined;
  let lastAuthContext: 'asUser' | 'asApp_fallback' = 'asUser';
  let truncated = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body: Record<string, unknown> = {
      jql,
      maxResults: PAGE_SIZE,
      fields: JIRA_SEARCH_FIELDS
    };
    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }

    const { response, authContext } = await executeSearchRequest(body);
    lastAuthContext = authContext;

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        authContext,
        issues: [],
        truncated: false,
        errorText
      };
    }

    const data = (await response.json()) as JqlSearchResponse;
    if (Array.isArray(data.issues)) {
      issues.push(...data.issues);
    }

    if (!data.nextPageToken || data.isLast) {
      nextPageToken = undefined;
      break;
    }
    nextPageToken = data.nextPageToken;
    if (page === MAX_PAGES - 1) {
      truncated = true;
    }
  }

  return {
    ok: true,
    status: 200,
    authContext: lastAuthContext,
    issues,
    truncated
  };
}

function buildTruncationWarning(baseWarning: string | undefined, truncated: boolean): string | undefined {
  if (!truncated) return baseWarning;
  const truncMsg = `Jira JQL sync hit the ${MAX_PAGES * PAGE_SIZE}-issue scan cap (additional issues were truncated); scope issues with a Fix Version to ensure complete coverage.`;
  return baseWarning ? `${baseWarning} ${truncMsg}` : truncMsg;
}

/**
 * Fetches live Jira Cloud issues for a project/Fix Version via `POST /rest/api/3/search/jql`
 * (using `api.asUser().requestJira` first to enforce caller permissions, falling back to
 * `api.asApp()` strictly when invoked outside a user context) and deterministically merges
 * them with Forge KVS state.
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
        mode: 'LIVE_FIX_VERSION',
        authContext: exactResult.authContext,
        truncated: exactResult.truncated,
        warning: buildTruncationWarning(undefined, exactResult.truncated)
      });
    }

    // If Fix Version doesn't exist in Jira yet (HTTP 400) or returned 0 issues, scan tagged
    // project issues (excluding issues explicitly assigned to a different Fix Version).
    if (exactResult.ok || exactResult.status === 400) {
      const projectJql = `project = "${escapeJqlString(projectKey)}" ORDER BY key ASC`;
      const projectResult = await queryJiraByJql(projectJql);
      if (projectResult.ok) {
        const baseWarn = exactResult.ok
          ? undefined
          : `Fix Version "${fixVersion}" not yet defined in Jira project ${projectKey}; synced CertGate-tagged project issues.`;
        return mergeJiraIssuesIntoState({
          kvsState: params.kvsState,
          liveIssues: projectResult.issues,
          fixVersion,
          mode: 'LIVE_PROJECT_FALLBACK',
          authContext: projectResult.authContext,
          truncated: projectResult.truncated,
          filterUntaggedLiveIssues: true,
          warning: buildTruncationWarning(baseWarn, projectResult.truncated)
        });
      }
      return mergeJiraIssuesIntoState({
        kvsState: params.kvsState,
        liveIssues: [],
        fixVersion,
        mode: 'KVS_FALLBACK',
        authContext: projectResult.authContext,
        warning: `Jira JQL query returned HTTP ${projectResult.status}; using Forge KVS state.`
      });
    }

    return mergeJiraIssuesIntoState({
      kvsState: params.kvsState,
      liveIssues: [],
      fixVersion,
      mode: 'KVS_FALLBACK',
      authContext: exactResult.authContext,
      warning: `Jira JQL query returned HTTP ${exactResult.status}; using Forge KVS state.`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return mergeJiraIssuesIntoState({
      kvsState: params.kvsState,
      liveIssues: [],
      fixVersion,
      mode: 'KVS_FALLBACK',
      authContext: 'none',
      warning: `Jira live sync unavailable (${message}); using Forge KVS state.`
    });
  }
}
