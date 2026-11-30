# External IDE MCP Setup Guide — CertGate MCP (`rovo:mcp` + `SKILL.md`)

Connect **Claude Code**, **Cursor**, **Codex**, or **Antigravity** directly to your Jira Cloud instance running **CertGate MCP** via **Atlassian Managed Rovo MCP Server (v2)** — zero local proxy servers, zero API tokens hardcoded in config files, and strict OAuth 2.1 `api.asUser()`-only user-permission enforcement (zero `api.asApp()` escalation).

---

## 1. Prerequisites & Mandatory Admin Toggle

1. **CertGate MCP installed on a Jira Cloud site with Rovo enabled**
   - Install via the Developer Console sharing link, or on your 90-day demo site via `forge deploy && forge install --demo-site -p jira`.
2. **MANDATORY — Enable External MCP Tool Exposure in Atlassian Admin**
   - Custom Forge `rovo:mcp` tools are **disabled for external MCP clients by default**.
   - As a site administrator, open **Atlassian Administration (`admin.atlassian.com`) → Apps → Sites → `<your-site>.atlassian.net` → Connected apps → CertGate MCP → Details** and toggle **Enable tools ("Expose tools to MCP-compatible apps")**.
3. **Atlassian Managed MCP Endpoints**
   - Unified Atlassian MCP progressive-discovery endpoint (Jira/Confluence + enabled Forge apps): `https://mcp.atlassian.com/v2/mcp`
   - Full tool-list unified endpoint (for gateways that require static tool discovery): `https://mcp.atlassian.com/v2/mcp?tools=all`
   - Direct app-scoped custom Forge MCP endpoint (recommended when progressive discovery does not surface custom Forge tools automatically): `https://mcp.atlassian.com/forge/<YOUR_FORGE_APP_ID>` *(for the hosted Codegeist 2026 distribution build, `<YOUR_FORGE_APP_ID>` is `117b3b2f-0dd9-4f8d-b835-6b41dc836426`; if you self-deploy via `forge register`, copy the UUID from your own `manifest.yml` `app.id`)*.

---

## 2. Connect Your IDE Coding Agent

### Option A — Claude Code (CLI)

1. Register Atlassian Managed MCP (HTTP transport):
   ```bash
   claude mcp add --transport http atlassian https://mcp.atlassian.com/v2/mcp
   ```
2. Inside a Claude Code session, run `/mcp` and select **`atlassian`** to complete the browser **OAuth 2.1** sign-in with your Atlassian account and select the site where CertGate MCP is installed.
3. Install the open-source CertGate pre-merge skill into your game repository:
   ```bash
   mkdir -p .claude/skills/certgate-mcp
   cp SKILL.md .claude/skills/certgate-mcp/SKILL.md
   ```

### Option B — Cursor

1. Install the official **Atlassian plugin for Cursor with MCP** from the Cursor Marketplace, **or** add the server directly in `.cursor/mcp.json`:
   ```json
   {
     "mcpServers": {
       "atlassian": {
         "url": "https://mcp.atlassian.com/v2/mcp"
       }
     }
   }
   ```
2. Trigger the OAuth 2.1 prompt in Cursor Settings → MCP and authorize `<your-site>.atlassian.net`.
3. Copy root [`SKILL.md`](../SKILL.md) into `.cursor/rules/` or `.agents/skills/certgate-mcp/SKILL.md` so Cursor automatically invokes CertGate MCP before merging asset, shader, or localization changes.

### Option C — Universal Agent Setup Prompt (Codex / Antigravity / Other MCP Clients)

Paste this prompt into any MCP-capable coding agent:
> *"Connect to the official Atlassian Rovo MCP server at `https://mcp.atlassian.com/v2/mcp`, complete OAuth 2.1 sign-in for my Jira Cloud site, and follow the pre-merge certification workflow defined in `SKILL.md`."*

---

## 3. Exposed CertGate MCP Tools (`manifest.yml` → `rovo:mcp`)

Once external tool exposure is enabled in Atlassian Admin and you authenticate against your site, Atlassian Managed MCP exposes all 5 deterministic Forge actions:

| Tool Key | Verb | Deterministic Function |
| :--- | :--- | :--- |
| `seed-demo-milestone` | `CREATE` | Loads the deterministic `Patch 1.4.0` multi-platform failure scenario into Forge KVS in < 1 second (refuses overwriting non-demo data or signed SHA-256 waivers unless `confirmOverwrite: true`). |
| `audit-milestone-budgets` | `GET` | Aggregates live Jira Fix Version + KVS deltas (`KB`/`MB`/`GB`) for VRAM, RAM, combined Unified Memory (`VRAM + RAM`: base PS5 `12,800 MB`, Xbox Series S `8,000 MB`, Switch `3,200 MB`, Steam Deck `14,000 MB`), OTA size, and shaders across all 5 targets + returns SHA-256 `auditDigest`. |
| `evaluate-platform-cert-checklist` | `GET` | Evaluates 19 platform & studio release gates across official Microsoft Learn Xbox GDK XR (`XR-045`, `XR-046`, `XR-055`, `XR-074`), CertGate public-guideline keys for Valve Steam Deck Verified (`SDV-001`–`004`) and Apple iOS (`IOS-ATT-EULA`, `IOS-BG-001`, studio UA gate `IOS-OTA-200`), and NDA-safe PS5/Switch Studio Templates (`PS5-SAVE-01`..`PS5-NET-04`, `NSW-SLEEP-01`..`NSW-LEGAL-04`) with fail-closed SHA-256 waiver chain validation. |
| `validate-localization-safety` | `GET` | Validates `{0}`/`{name}`/`%s`/`%d` placeholder parity (ignoring `%%`, `{{`/`}}`, and percentages like `"+20% damage"` / `"50%off"` / `"{0}%off"`, while catching real `"{0}%s"` / `"%d개"` tokens), `\n`/`<br>` line breaks, rich-text tag balance (including `<a href="...">`, `<sprite name="...">`, and case-sensitive inline gamepad glyphs like `<b>Press <B></b>`), `maxChars`, and `de`/`ru` `1.35x` UI overflow. |
| `log-cert-waiver` | `CREATE` | Appends a human-approved, SHA-256 hash-chained waiver (`rationale >= 12 chars`) to Forge KVS, binding `approverAccountId` strictly and fail-closed from platform-signed Forge invocation context (`context.accountId` / `context.principal.accountId`). |

---

## 4. End-to-End Live Verification Prompts (Copy & Run)

Run these 4 prompts sequentially inside your connected IDE agent to verify every path:

1. **Prompt 1 (Seed 30-Second Judge Demo)**
   > *"Use CertGate MCP `seed-demo-milestone` for project `GAME` so we have the Patch 1.4.0 baseline ready."*
2. **Prompt 2 (Pre-Merge Hardware & OTA Gate)**
   > *"Before I open this PR, run CertGate MCP `audit-milestone-budgets` for project `GAME`, Fix Version `Patch 1.4.0`, across `PS5,XBOX_SERIES,SWITCH,IOS,STEAM_DECK`. Tell me which Jira tickets breach iOS 200 MB OTA or Switch Unified Memory and include the SHA-256 audit digest."*
3. **Prompt 3 (Platform Certification Gate Check)**
   > *"Run `evaluate-platform-cert-checklist` for `GAME` `Patch 1.4.0` and list every blocking PS5/Xbox/Switch/iOS/Steam Deck gate with remediation steps."*
4. **Prompt 4 (Localization Crash & Overflow Pre-Commit Gate)**
   > *"Run `validate-localization-safety` on `GAME-104` and block the commit if any German or Japanese string breaks format placeholders, rich-text tags, or the 32-character HUD limit."*

Expected PR receipt format (per [`SKILL.md`](../SKILL.md)):
```text
[CertGate MCP] FixVersion: Patch 1.4.0 | Budget: CERT_REJECT_RISK | Cert: CERT_REJECT_RISK | Locale: CERT_REJECT_RISK
[Audit SHA-256] budget=<64-hex> | cert=<64-hex> | locale=<64-hex>
```

---

## 5. Troubleshooting

- **CertGate tools not appearing in tool list (most common cause):**
  1. Confirm the site admin enabled **Atlassian Admin → Apps → Sites → `<your-site>.atlassian.net` → Connected apps → CertGate MCP → Details → Expose tools to MCP-compatible apps**.
  2. Confirm you selected the exact `<your-site>.atlassian.net` site during OAuth 2.1 consent.
  3. If your client does not trigger progressive discovery automatically, switch the URL to `https://mcp.atlassian.com/v2/mcp?tools=all` or the dedicated app-scoped Forge MCP endpoint `https://mcp.atlassian.com/forge/<YOUR_FORGE_APP_ID>` (replace `<YOUR_FORGE_APP_ID>` with your app UUID from `manifest.yml`, or `117b3b2f-0dd9-4f8d-b835-6b41dc836426` if installed from the hosted Codegeist distribution link).
- **First-run `NEEDS_AUTHENTICATION` / OAuth consent error from external MCP client:** Because CertGate calls Jira Cloud strictly via `api.asUser().requestJira` (`GET /rest/api/3/mypermissions`), your Atlassian account must accept Forge app access consent once before external MCP calls succeed. Open **`CertGate Readiness`** once inside your Jira Cloud project in a browser, approve the Forge app consent prompt, and then retry your IDE MCP tool call.
- **Live Jira ticket tags not reflected:** Ensure the Jira ticket either belongs to the target Fix Version or carries no conflicting Fix Version with explicit CertGate labels (`vram:+160mb`, `ota:+92mb`, `PS5-SAVE-01:FAILED`, `XR-045`, `NSW-SAVE-02`). Check `jiraSync.mode` (`LIVE_FIX_VERSION`, `LIVE_PROJECT_FALLBACK`, or `KVS_FALLBACK` on transient JQL outages after `BROWSE_PROJECTS` verification) and `jiraSync.authContext` (`asUser` or `none`; CertGate never escalates to `api.asApp()`).
- **Checking Forge backend execution logs:** Run `forge logs -e production` (or `-e development`) locally to inspect real-time tool invocations.
