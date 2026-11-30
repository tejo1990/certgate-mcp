# CertGate MCP

**Deterministic Game Studio & LiveOps Platform Certification Guard for Atlassian Forge & Rovo MCP**

> **Codegeist 2026** (`Apps for Specialized Industries` · `Best App with Atlassian MCP` · `Best Agents`)
> 100% **Runs on Atlassian Forge** — zero external network egress, zero `@forge/llm` token billing, SHA-256 verifiable audit digests.

## What Problem It Solves

Failing a Sony PS5 TRC, Xbox XR (Series S parity), Nintendo Switch Lotcheck, or Steam Deck Verified submission resets the 4–7 business day platform certification queue—typically costing game studios **tens of thousands of dollars in extended QA/engineering crunch and missed launch windows (2–4 weeks of slip)**. Crossing Apple's **default 200 MB cellular OTA prompt threshold (`Ask If Over 200 MB`)** similarly triggers a Wi-Fi download wall that hurts mobile user-acquisition install conversion.

CertGate MCP brings deterministic certification gating directly into **Jira Cloud UI Kit**, **Rovo Agent (`Release Cert Producer`)**, **Rovo Skills (`rovo:skill`)**, and **external IDE coding agents via Atlassian Managed MCP (`rovo:mcp` + open-source `SKILL.md`)**.

## Core Deterministic Modules (`src/engine/` & `src/jira/`)

1. **Milestone Hardware & OTA Budget Guard (`audit-milestone-budgets`)**
   - Aggregates per-ticket `vramDeltaMb`, `ramDeltaMb`, `packageSizeDeltaMb`, and `shaderVariantDelta` across any Jira Fix Version (starting from clean `0` baselines on new projects, supporting `KB`/`MB`/`GB` label/ADF parsing while ignoring prose cap descriptions, and exposing a live Fix Version switcher on the Jira Project Page).
   - Enforces **combined Unified Memory (`VRAM + RAM`) ceilings** for shared-pool hardware (**base PS5 `12,800 MB` (`12.5 GB`)**, **Xbox Series S parity `8,000 MB`**, **Switch `3,200 MB`**, **Steam Deck `14,000 MB`**) alongside conservative VRAM/RAM sub-pool caps and Apple's **default `200 MB` cellular OTA prompt threshold**, ranking platform-scoped `topOffenders` tickets.
2. **Platform Certification Rule Matrix (`evaluate-platform-cert-checklist`)**
   - Evaluates 19 platform & studio release gates (18 mandatory platform gates + 1 iOS 200 MB cellular OTA studio UA gate) combining **official public Microsoft Learn Xbox GDK XR IDs (`XR-045`, `XR-046`, `XR-055`, `XR-074`)**, **CertGate canonical keys mapped to public Valve Steamworks Verified categories (`SDV-001`–`004`, incl. `>= 9px` min / `12px+` recommended legibility) and public Apple App Store Review Guidelines (`IOS-ATT-EULA`, `IOS-BG-001`, studio UA gate `IOS-OTA-200`)**, and **explicit NDA-safe Studio Compliance Templates** for Sony PS5 (`PS5-SAVE-01`, `PS5-CTRL-02`, `PS5-SUSP-03`, `PS5-NET-04`) and Nintendo Switch (`NSW-SLEEP-01`, `NSW-SAVE-02`, `NSW-CTRL-03`, `NSW-LEGAL-04`)—ensuring confidential NDA rule packs stay inside tenant-isolated Forge KVS with zero external egress.
3. **Localization Placeholder & UI Overflow Guard (`validate-localization-safety`)**
   - Validates `{0}`, `{name}`, `%s`, `%d`, `%1$s` placeholder multiset parity (ignoring `%%`, escaped `{{`/`}}`, and percentages like `"+20% damage"`, `"50%off"`, or `"{0}%off"`, while still catching real `"{0}%s"` / `"%d개"` placeholders), `\n` / `<br>` newline parity, balanced rich-text markup (`<color>...</color>`, `<a href="...">...</a>`, `<span class="...">...</span>`, `<b>...</b>`, self-closing `<sprite name="...">`, and case-sensitive inline gamepad glyphs like `<b>Press <B></b>`), hard `maxChars` ceilings, and `de`/`ru` `1.35x` UI expansion ratios.
4. **Immutable SHA-256 Waiver Hash Chain (`log-cert-waiver` & 1-Click UI Signing)**
   - Binds approver attribution strictly and fail-closed to the authenticated Forge invocation `context.accountId` across both Jira UI (`logWaiverFromUi`) and Rovo/MCP (`logCertWaiverAction`), enforces Jira project `EDIT_ISSUES`/`ADMINISTER_PROJECTS` permissions via `GET /rest/api/3/mypermissions`, chains records via `sha256(previousHash + canonicalPayload)`, protects existing state/waivers from accidental demo overwrite (`confirmOverwrite`), and enforces fail-closed tamper rejection on every audit.
5. **Live Jira Cloud REST v3 Sync (`GET /rest/api/3/mypermissions` + `POST /rest/api/3/search/jql`)**
   - Uses **`api.asUser().requestJira` exclusively** (zero `api.asApp()` calls or fallback anywhere in the codebase). Strictly fails closed on `GET /rest/api/3/mypermissions` before touching Forge KVS (`BROWSE_PROJECTS` for reads, `EDIT_ISSUES`/`ADMINISTER_PROJECTS` for writes); only after `BROWSE_PROJECTS` succeeds may a transient JQL outage degrade cleanly to KVS for that authorized caller. Supports `nextPageToken` pagination, explicit 200-issue truncation warnings, `KB`/`MB`/`GB` metric parsing, cert tags (`PS5-SAVE-01:FAILED`, `XR-045`, `NSW-SAVE-02`), and Confluence Cloud sign-off URLs.

## Documentation & Submission Assets

- [Open-Source IDE Skill (`SKILL.md`)](./SKILL.md) — Pre-merge workflow for Claude Code, Cursor, Codex, and Antigravity
- [External IDE MCP Setup Guide (`docs/02_external_mcp_guide.md`)](./docs/02_external_mcp_guide.md) — Connecting to `https://mcp.atlassian.com/v2/mcp` via OAuth 2.1
- [Codegeist 2026 4m 30s Demo Video Script (`docs/01_demo_video_script.md`)](./docs/01_demo_video_script.md)
- [Privacy Policy (`PRIVACY.md`)](./PRIVACY.md) · [Terms of Service (`TERMS.md`)](./TERMS.md) · [MIT License (`LICENSE`)](./LICENSE)

## Project Structure

```text
├── manifest.yml                             # rovo:mcp, rovo:agent, rovo:skill, action, jira:issuePanel, jira:projectPage (app.rovo staged for CLI schema rollout)
├── SKILL.md                                 # Open-source IDE Agent Skill (Claude Code / Cursor / Codex / Antigravity)
├── skills/certgate-release-guard/
│   ├── SKILL.md                             # Forge rovo:skill instruction manifest
│   └── references/platform-caps.md          # Hard hardware/OTA reference table
├── src/
│   ├── index.ts                             # Forge function entrypoint
│   ├── engine/                              # 100% pure deterministic TypeScript core + SHA-256 digests
│   ├── storage/certStore.ts                 # Forge KVS persistence
│   ├── actions/index.ts                     # Rovo Agent / Skill / MCP action handlers
│   ├── resolvers/index.ts                   # Forge UI Kit resolvers
│   └── frontend/                            # Native Forge UI Kit (issuePanel.tsx, projectPage.tsx)
└── tests/                                   # Vitest unit tests + @forge/manifest schema validation
```

## Prerequisites & Local Verification

- **Forge CLI (`@forge/cli@16.x`)** requires **Node.js `^22.23.4` or `^24.22.1`** (`nvm install 24 && nvm use 24 && npm install -g @forge/cli@latest`).
- Run local deterministic tests and official `@forge/manifest` schema verification:

```bash
npm install
npm run typecheck
npm test
```

## Installing or Deploying to a Free 90-Day Rovo Demo Site

- **Fastest evaluation (recommended for Codegeist judges):** Install the pre-deployed `production` version directly via the **Developer Console App Distribution sharing link** included on the Devpost submission page—no CLI registration required.
- **Self-deploying from source:**

```bash
forge login
forge register
forge site provision
forge deploy
forge install --demo-site
```

> **Note on Atlassian's `2027-01-05` `app.rovo` Manifest Enforcement:** As of `@forge/cli@16.0.0` / `@forge/manifest@13.9.1`, `AppSchema` does not yet accept `app.rovo` (`additionalProperties: false`). If you re-deploy from source on or after **January 5, 2027** with a newer `@forge/cli` that enables `app.rovo`, add the following block under `app:` in `manifest.yml` before running `forge deploy`:
> ```yaml
> app:
>   id: ari:cloud:ecosystem::app/<your-app-id>
>   runtime:
>     name: nodejs24.x
>   rovo:
>     tag: certgate
>     description: Deterministic game platform certification, unified memory, and localization guard
>     keywords: [game-cert, vram, localization, waivers]
> ```
