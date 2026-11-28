# CertGate MCP

**Deterministic Game Studio & LiveOps Platform Certification Guard for Atlassian Forge & Rovo MCP**

> **Codegeist 2026** (`Apps for Specialized Industries` · `Best App with Atlassian MCP` · `Best Agents`)
> 100% **Runs on Atlassian Forge** — zero external network egress, zero `@forge/llm` token billing, SHA-256 verifiable audit digests.

## What Problem It Solves

Failing a Sony PS5 TRC, Xbox XR (Series S parity), Nintendo Switch Lotcheck, Apple iOS 200 MB cellular OTA cap, or Steam Deck Verified submission costs game studios **$50,000+ in resubmission/QA burn and 2–4 weeks of launch delay**.

CertGate MCP brings deterministic certification gating directly into **Jira Cloud UI Kit**, **Rovo Agent (`Release Cert Producer`)**, **Rovo Skills (`rovo:skill`)**, and **external IDE coding agents via Atlassian Managed MCP (`rovo:mcp` + open-source `SKILL.md`)**.

## Core Deterministic Modules (`src/engine/`)

1. **Milestone Hardware & OTA Budget Guard (`audit_milestone_budgets`)**
   - Aggregates per-ticket `vramDeltaMb`, `ramDeltaMb`, `packageSizeDeltaMb`, and `shaderVariantDelta` across a Jira Fix Version.
   - Enforces hard caps (e.g., iOS `200 MB` cellular OTA, Switch `3,200 MB` VRAM, Xbox Series S `8,192 MB` parity ceiling) and ranks `topOffenders` tickets.
2. **Platform Certification Rule Matrix (`evaluate_platform_cert_checklist`)**
   - Evaluates 19 mandatory gates across **PS5 TRC**, **Xbox XR**, **Nintendo Lotcheck**, **iOS App Store**, and **Steam Deck Verified** against linked Jira QA evidence, Confluence sign-off URLs, and non-expired waivers.
3. **Localization Placeholder & UI Overflow Guard (`validate_localization_safety`)**
   - Validates `{0}`, `{name}`, `%s`, `%d`, `%1$s` placeholder multiset parity (ignoring `%%`), `\n` / `<br>` newline parity, balanced rich-text markup (`<color>...</color>`, `<b>...</b>`), hard `maxChars` ceilings, and `de`/`ru` `1.35x` UI expansion ratios.
4. **Immutable SHA-256 Waiver Hash Chain (`log_cert_waiver`)**
   - Records executive producer exceptions in Forge KVS chained via `sha256(previousHash + canonicalPayload)` and verifies tamper resistance on every audit.

## Project Structure

```text
├── manifest.yml                             # app.rovo, rovo:mcp, rovo:agent, rovo:skill, action, jira:issuePanel, jira:projectPage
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

## Deploying to a Free 90-Day Rovo Demo Site

```bash
forge login
forge register
forge site provision
forge deploy
forge install --demo-site
```
