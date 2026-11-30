# Privacy Policy — CertGate MCP

**Effective Date:** November 29, 2026
**Developer:** Taejun Lee (`penpallee-dev`, independent developer)
**Contact:** `penpallee@gmail.com`
**Forge App ARI:** `ari:cloud:ecosystem::app/117b3b2f-0dd9-4f8d-b835-6b41dc836426`

## 1. Runs on Atlassian — Zero External Network Egress

CertGate MCP is built 100% on **Atlassian Forge** (`Runs on Atlassian` eligible).

- **Zero external servers:** CertGate MCP declares **no external egress domains** in `manifest.yml` and makes **zero outbound HTTP calls** outside Atlassian Cloud.
- **Zero third-party LLM transmission:** CertGate MCP does **not** call `@forge/llm`, OpenAI, Anthropic, or any external AI endpoint from its Forge backend. All budget aggregation, certification rule evaluation, localization placeholder validation, and SHA-256 hash chaining execute deterministically in TypeScript inside Atlassian Forge.
- **Native Rovo, Managed MCP & User Permission Enforcement:** When invoked via Jira UI, Rovo Chat (`rovo:agent` / `rovo:skill`), or Atlassian Managed MCP (`rovo:mcp`), authentication is governed by Atlassian Cloud OAuth 2.1. Before reading or mutating tenant Forge KVS project state, CertGate verifies caller permissions via `GET /rest/api/3/mypermissions` (`api.asUser()`, `read:jira-work` scope: `BROWSE_PROJECTS` for reads, `EDIT_ISSUES` / `ADMINISTER_PROJECTS` for writes) and queries live Jira issues (`POST /rest/api/3/search/jql`) via **`api.asUser().requestJira` first**. HTTP `401`/`403`/`404` denials and `NEEDS_AUTHENTICATION` / OAuth consent errors **always fail closed**—never escalating to `api.asApp()` and never leaking Forge KVS state via fallback. Waiver attribution binds `approverAccountId` strictly and fail-closed to the authenticated Forge invocation `context.accountId` across both Jira UI (`logWaiverFromUi`) and Rovo/MCP (`logCertWaiverAction`).

## 2. Data Accessed & Permissions

CertGate MCP requests only the minimum Forge scopes required to operate:

| Scope | Purpose |
| :--- | :--- |
| `read:jira-work` | Read-only JQL query (`POST /rest/api/3/search/jql` via `asUser()` first) for issue keys, summaries, labels, status categories, Fix Versions, and description budget/certification tags in the active Jira project. |
| `storage:app` | Persist per-project milestone budgets, certification evidence metadata, optional localization audit samples, and the SHA-256 waiver chain inside Atlassian-hosted Forge KVS. |

CertGate MCP does **not** write to or mutate Jira issues, does **not** access attachments, and does **not** read user email addresses or passwords.

## 3. Data Stored in Forge KVS

All application state is stored exclusively inside Atlassian's tenant-isolated Forge Key-Value Store (`@forge/kvs`):

- Jira project key, Fix Version label, and numeric hardware/OTA budget deltas (`vramDeltaMb`, `ramDeltaMb`, `packageSizeDeltaMb`, `shaderVariantDelta`)
- Platform certification rule statuses (`PS5-*`, `XR-*`, `NSW-*`, `IOS-*`, `SDV-*`), linked Jira issue keys, and Confluence sign-off URLs
- Optional localization key/string pairs submitted for placeholder and UI overflow checks
- Certification waiver audit records containing the approving Atlassian `accountId`, timestamp, written rationale, optional expiry timestamp, and chained SHA-256 hashes

No personal data is exported, sold, shared with third parties, or used to train machine learning models.

## 4. Data Retention, Residency & Deletion

- **Residency & Security:** Data storage, encryption at rest, encryption in transit, and tenant isolation are managed directly by Atlassian Forge infrastructure.
- **Deletion:** Site administrators may uninstall CertGate MCP from their Atlassian Cloud site at any time via **Apps → Manage apps**, which terminates access and triggers Atlassian Forge's standard tenant storage cleanup lifecycle.
- **Inquiries:** For privacy questions or data deletion requests, contact `penpallee@gmail.com`.
