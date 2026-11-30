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

export class JiraAuthorizationError extends Error {
  readonly projectKey: string;
  readonly statusCode?: number;

  constructor(message: string, projectKey: string, statusCode?: number) {
    super(message);
    this.name = 'JiraAuthorizationError';
    this.projectKey = projectKey;
    this.statusCode = statusCode;
  }
}

export function escapeJqlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function isAuthOrConsentError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /NEEDS_AUTHENTICATION|consent|unauthorized|forbidden|\b401\b|\b403\b/i.test(msg);
}

interface MyPermissionsResponse {
  permissions?: Record<string, { havePermission?: boolean }>;
}

/**
 * Verifies the calling Atlassian user's real Jira project permissions via
 * `GET /rest/api/3/mypermissions` (`api.asUser()` ONLY, `read:jira-work` scope).
 * - Strictly 100% fail-closed for BOTH `BROWSE` and `WRITE`: any missing user session,
 *   network/API error, non-2xx HTTP status (`400`/`401`/`403`/`404`/`429`/`5xx`),
 *   `NEEDS_AUTHENTICATION`, or `havePermission !== true` throws `JiraAuthorizationError`
 *   before Forge KVS is ever accessed.
 */
export async function assertJiraProjectAccess(
  projectKey: string,
  level: 'BROWSE' | 'WRITE'
): Promise<void> {
  const normalizedKey = projectKey.trim().toUpperCase();
  if (!normalizedKey) {
    throw new JiraAuthorizationError('A valid Jira projectKey is required.', '');
  }

  if (typeof api.asUser !== 'function') {
    throw new JiraAuthorizationError(
      `Authenticated user context is required to verify Jira ${level.toLowerCase()} permission for project ${normalizedKey}.`,
      normalizedKey,
      401
    );
  }

  let response: Awaited<ReturnType<ReturnType<typeof api.asUser>['requestJira']>>;
  try {
    response = await api
      .asUser()
      .requestJira(
        route`/rest/api/3/mypermissions?projectKey=${normalizedKey}&permissions=BROWSE_PROJECTS,EDIT_ISSUES,ADMINISTER_PROJECTS`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' }
        }
      );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const statusCode = isAuthOrConsentError(err) ? 401 : 403;
    throw new JiraAuthorizationError(
      `Unable to verify Jira ${level.toLowerCase()} permission for project ${normalizedKey} (${msg}).`,
      normalizedKey,
      statusCode
    );
  }

  if (!response.ok) {
    throw new JiraAuthorizationError(
      `Access denied: unable to verify Jira ${level.toLowerCase()} permission for project ${normalizedKey} (HTTP ${response.status}).`,
      normalizedKey,
      response.status
    );
  }

  const data = (await response.json()) as MyPermissionsResponse;
  const perms = data?.permissions;
  const canBrowse = perms?.BROWSE_PROJECTS?.havePermission === true;
  if (!canBrowse) {
    throw new JiraAuthorizationError(
      `Access denied: authenticated user lacks BROWSE_PROJECTS permission for Jira project ${normalizedKey}.`,
      normalizedKey,
      403
    );
  }

  if (level === 'WRITE') {
    const canWrite =
      perms?.EDIT_ISSUES?.havePermission === true ||
      perms?.ADMINISTER_PROJECTS?.havePermission === true;
    if (!canWrite) {
      throw new JiraAuthorizationError(
        `Access denied: authenticated user lacks EDIT_ISSUES or ADMINISTER_PROJECTS permission for Jira project ${normalizedKey}.`,
        normalizedKey,
        403
      );
    }
  }
}

export interface LiveJiraIssueMetadata {
  issueKey: string;
  summary?: string;
  fixVersions: string[];
}

/**
 * Fetches live `fixVersions` and `summary` for a single Jira issue via
 * `GET /rest/api/3/issue/{issueKey}?fields=fixVersions,summary` (`api.asUser()` ONLY).
 * - Fails closed (`JiraAuthorizationError`) on HTTP 401/403 or OAuth consent denials.
 * - Returns `null` cleanly if the issue only exists in demo KVS (HTTP 404) or on transient errors.
 */
export async function fetchJiraIssueMetadata(
  issueKey: string
): Promise<LiveJiraIssueMetadata | null> {
  const normalizedIssue = issueKey.trim().toUpperCase();
  if (!normalizedIssue || typeof api.asUser !== 'function') {
    return null;
  }

  let response: Awaited<ReturnType<ReturnType<typeof api.asUser>['requestJira']>>;
  try {
    response = await api
      .asUser()
      .requestJira(route`/rest/api/3/issue/${normalizedIssue}?fields=fixVersions,summary`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
  } catch (err) {
    if (isAuthOrConsentError(err)) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new JiraAuthorizationError(
        `Authentication or OAuth consent required to inspect Jira issue ${normalizedIssue} (${msg}).`,
        normalizedIssue.split('-')[0] || '',
        401
      );
    }
    return null;
  }

  if (response.status === 401 || response.status === 403) {
    throw new JiraAuthorizationError(
      `Access denied: authenticated user lacks permission to view Jira issue ${normalizedIssue} (HTTP ${response.status}).`,
      normalizedIssue.split('-')[0] || '',
      response.status
    );
  }

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    fields?: {
      summary?: string | null;
      fixVersions?: Array<{ name?: string | null }> | null;
    } | null;
  };
  const summary = data?.fields?.summary?.trim() || undefined;
  const fixVersions = (data?.fields?.fixVersions ?? [])
    .map((v) => v?.name?.trim())
    .filter((name): name is string => Boolean(name));

  return {
    issueKey: normalizedIssue,
    summary,
    fixVersions
  };
}

async function executeSearchRequest(
  body: Record<string, unknown>,
  projectKey: string
): Promise<{
  response: Awaited<ReturnType<ReturnType<typeof api.asUser>['requestJira']>>;
  authContext: 'asUser';
}> {
  if (typeof api.asUser !== 'function') {
    throw new JiraAuthorizationError(
      `Authenticated user context is required to query Jira project ${projectKey}.`,
      projectKey,
      401
    );
  }

  const init = {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };

  // Security invariant: ALWAYS invoke Jira Cloud strictly via api.asUser().requestJira
  // (zero api.asApp() fallback anywhere in the codebase).
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, init);
  return { response, authContext: 'asUser' };
}

async function queryJiraByJql(
  jql: string,
  projectKey: string
): Promise<{
  ok: boolean;
  status: number;
  authContext: 'asUser';
  issues: JiraRawIssue[];
  truncated: boolean;
  errorText?: string;
}> {
  const issues: JiraRawIssue[] = [];
  let nextPageToken: string | undefined;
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

    const { response, authContext } = await executeSearchRequest(body, projectKey);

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
    authContext: 'asUser',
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
 * strictly using `api.asUser().requestJira` (never `api.asApp()`) and deterministically merges
 * them with Forge KVS state. Callers MUST verify `assertJiraProjectAccess(projectKey, 'BROWSE')`
 * prior to invoking this function so KVS state is only ever returned to authorized users.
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
    const exactResult = await queryJiraByJql(exactJql, projectKey);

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

    // Fail-closed security invariant: NEVER expose Forge KVS state when Jira rejects caller auth/permissions.
    if (exactResult.status === 401 || exactResult.status === 403) {
      throw new JiraAuthorizationError(
        `Access denied: authenticated user lacks Jira browse permission for project ${projectKey} (HTTP ${exactResult.status}).`,
        projectKey,
        exactResult.status
      );
    }

    // If Fix Version doesn't exist in Jira yet (HTTP 400) or returned 0 issues, scan tagged
    // project issues (excluding issues explicitly assigned to a different Fix Version).
    if (exactResult.ok || exactResult.status === 400) {
      const projectJql = `project = "${escapeJqlString(projectKey)}" ORDER BY key ASC`;
      const projectResult = await queryJiraByJql(projectJql, projectKey);
      if (projectResult.status === 401 || projectResult.status === 403) {
        throw new JiraAuthorizationError(
          `Access denied: authenticated user lacks Jira browse permission for project ${projectKey} (HTTP ${projectResult.status}).`,
          projectKey,
          projectResult.status
        );
      }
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
    if (err instanceof JiraAuthorizationError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    if (isAuthOrConsentError(err)) {
      throw new JiraAuthorizationError(
        `Authentication or OAuth consent required to access Jira project ${projectKey} (${message}).`,
        projectKey,
        401
      );
    }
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
