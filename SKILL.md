---
name: certgate-mcp-premerge-guard
description: >-
  Open-source Agent Skill for Claude Code, Cursor, Codex, and Antigravity to invoke CertGate MCP
  on Atlassian Forge (rovo:mcp) before merging game assets, shader passes, platform SDK changes,
  or localization tables into a release branch.
---

# CertGate MCP — Pre-Merge Game Platform Certification Skill

Use this open-source skill in your IDE coding agent (Claude Code, Cursor, Codex, Antigravity)
connected to **Atlassian Managed MCP** (`https://mcp.atlassian.com/v2/mcp` for unified discovery, or
`https://mcp.atlassian.com/forge/<YOUR_FORGE_APP_ID>` for direct app-scoped custom Forge MCP binding)
with the **CertGate MCP** Forge app (`rovo:mcp` module `certgate-mcp-server`) installed on your Jira Cloud site.

## Why This Skill Exists

A single failed Sony PS5 TRC, Xbox XR, or Nintendo Lotcheck certification pass resets the
4–7 business day platform QA review clock—typically burning tens of thousands of dollars in
extended QA/engineering crunch and causing 2–4 weeks of launch slip. Likewise, exceeding Apple's
default 200 MB cellular OTA prompt threshold (`Ask If Over 200 MB`) triggers a Wi-Fi download
friction wall that hurts mobile user-acquisition install conversion.
CertGate MCP runs **100% deterministic TypeScript verification on Atlassian Forge** (`Runs on Atlassian`,
zero external egress, zero LLM billing) and returns tamper-evident SHA-256 audit digests directly to
both Jira and your IDE agent.

## Trigger Conditions

Invoke CertGate MCP tools **before** opening or merging a PR that touches any of:
- Textures, meshes, cinematics, audio banks, or asset bundles (`*.uasset`, `*.unity`, `*.pak`, `*.bank`, `*.bnk`)
- Shaders / materials (`*.hlsl`, `*.glsl`, `*.shader`, `*.usf`)
- Platform SDK / save-system / controller / suspend-resume code
- Localization string tables (`*.csv`, `*.json`, `*.po`, `*.locres`, `*.strings`)

## Deterministic Tool Workflow

### 1. Check Milestone Hardware & OTA Budgets
Call CertGate MCP tool **`audit-milestone-budgets`**:
```json
{
  "projectKey": "GAME",
  "fixVersion": "Patch 1.4.0",
  "targetPlatforms": "PS5,XBOX_SERIES,SWITCH,IOS,STEAM_DECK"
}
```
- **STOP MERGE** if `overallVerdict === "CERT_REJECT_RISK"` (for example, iOS OTA > 200 MB default cellular prompt threshold, or Switch unified `VRAM + RAM` > 3,200 MB).
- Quote the exact `topOffenders` tickets and negative headroom in your PR review comment.

### 2. Audit Mandatory Platform Certification Gates
Call CertGate MCP tool **`evaluate-platform-cert-checklist`**:
```json
{
  "projectKey": "GAME",
  "fixVersion": "Patch 1.4.0",
  "platforms": "PS5,XBOX_SERIES,SWITCH,IOS,STEAM_DECK"
}
```
- Verify every blocking rule (`PS5-SAVE-01`, `XR-045`, `XR-074`, `NSW-SAVE-02`, `IOS-OTA-200`, `SDV-001`, etc.) has either `PASS` (verified Jira QA ticket + Confluence wiki sign-off where required) or an active, chain-verified `WAIVED` record.
- Check `waiverChainIntegrity.valid === true` (if tampered, all waivers fail closed and `overallVerdict` becomes `CERT_REJECT_RISK`).

### 3. Validate Localization Placeholders & UI Overflow
Before committing any edited localization file, extract the changed entries and call
**`validate-localization-safety`**:
```json
{
  "issueKey": "GAME-104",
  "requiredLocales": "en,ko,ja,de",
  "localeEntriesJson": "[{\"key\":\"combat.crit_hit\",\"maxChars\":48,\"translations\":{\"en\":\"{player} dealt {damage} critical damage!\",\"ko\":\"{player}님이 {damage} 치명타 피해를 입혔습니다!\",\"ja\":\"{player}は{damage}の会心ダメージを与えた！\",\"de\":\"{player} verursacht {damage} kritischen Schaden!\"}}]"
}
```
- **STOP COMMIT** on any `PLACEHOLDER_MISMATCH`, `UNBALANCED_MARKUP`, `MISSING_KEY`, or `UI_OVERFLOW_HARD_CAP`.

### 4. Log Explicit Producer Waiver (Human-Approved Only)
Only after explicit producer sign-off, call **`log-cert-waiver`** (the approving `approverAccountId` is bound automatically and non-spoofably from your authenticated Atlassian OAuth 2.1 session context):
```json
{
  "projectKey": "GAME",
  "fixVersion": "Patch 1.4.0",
  "ruleId": "SDV-001",
  "rationale": "Steam Deck launch deferred to Patch 1.4.1 hotfix per Executive Producer sign-off.",
  "expiresAt": "2026-12-31T23:59:59Z"
}
```

### 5. Zero-Friction Demo Seeding (Judges & Sandbox Evaluation)
If testing on a fresh Jira Cloud demo site, call **`seed-demo-milestone`** with `{"projectKey": "GAME"}`
to load the deterministic `Patch 1.4.0` multi-platform failure scenario in under 1 second. If the project
already contains non-demo tickets or signed SHA-256 waivers, the tool refuses overwrite by default unless
`confirmOverwrite: true` is passed explicitly.

## Required PR Footer Format

Include the deterministic receipt from CertGate MCP in every release PR description:
```text
[CertGate MCP] FixVersion: Patch 1.4.0 | Budget: CERT_PASS | Cert: CERT_PASS | Locale: CERT_PASS
[Audit SHA-256] budget=<digest> | cert=<digest> | locale=<digest>
```
