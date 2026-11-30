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

function isMissingUserContextError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  // Security invariant: NEVER treat NEEDS_AUTHENTICATION / OAuth consent denials as missing user context.
  // Escalating an unconsented or unauthorized caller to api.asApp() would bypass Jira browse permissions.
  if (isAuthOrConsentError(err)) {
    return false;
  }
  return /user\s+context|offline\s+user|no\s+user\s+context|not\s+available\s+in\s+this\s+context|asUser\(\)\s+cannot\s+be\s+used/i.test(
    msg
  );
}

interface MyPermissionsResponse {
  permissions?: Record<string, { havePermission?: boolean }>;
}

/**
 * Verifies the calling Atlassian user's real Jira project permissions via
 * `GET /rest/api/3/mypermissions` (`api.asUser()`, `read:jira-work` scope).
 * - Always fails closed (throws `JiraAuthorizationError`) on HTTP 401/403/404,
 *   `NEEDS_AUTHENTICATION`, or `havePermission !== true`.
 * - For `WRITE` mutations, also fails closed if no user context exists or permission verification fails.
 * - For `BROWSE` reads, permits graceful KVS fallback ONLY on non-auth transient network/5xx errors
 *   or legitimate non-user background contexts.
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
    if (level === 'WRITE') {
      throw new JiraAuthorizationError(
        `Authenticated user context is required to modify CertGate state for project ${normalizedKey}.`,
        normalizedKey,
        401
      );
    }
    return;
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
    if (isAuthOrConsentError(err)) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new JiraAuthorizationError(
        `Authentication or OAuth consent required to access Jira project ${normalizedKey} (${msg}).`,
        normalizedKey,
        401
      );
    }
    if (level === 'BROWSE' && isMissingUserContextError(err)) {
      return;
    }
    if (level === 'WRITE') {
      const msg = err instanceof Error ? err.message : String(err);
      throw new JiraAuthorizationError(
        `Unable to verify Jira write permission for project ${normalizedKey} (${msg}).`,
        normalizedKey,
        403
      );
    }
    // Transient non-auth outage on read path -> allow caller to degrade gracefully to KVS
    return;
  }

  if (response.status === 401 || response.status === 403 || response.status === 404) {
    throw new JiraAuthorizationError(
      `Access denied: authenticated user lacks Jira ${level.toLowerCase()} permission for project ${normalizedKey} (HTTP ${response.status}).`,
      normalizedKey,
      response.status
    );
  }

  if (!response.ok) {
    if (level === 'WRITE') {
      throw new JiraAuthorizationError(
        `Unable to verify Jira write permissions for project ${normalizedKey} (HTTP ${response.status}).`,
        normalizedKey,
        response.status
      );
    }
    return;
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
      const projectResult = await queryJiraByJql(projectJql);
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
