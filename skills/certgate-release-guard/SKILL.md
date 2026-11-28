---
name: certgate-release-guard
description: >-
  Deterministically audit game milestone VRAM/RAM/OTA/shader budgets, console and mobile platform
  certification gates (PS5 TRC, Xbox XR, Nintendo Lotcheck, iOS 200 MB cellular OTA, Steam Deck
  Verified), localization format placeholders, and SHA-256 certification waivers before merging or
  submitting a release build.
allowed-tools: audit-milestone-budgets evaluate-platform-cert-checklist validate-localization-safety log-cert-waiver seed-demo-milestone
---

# CertGate Release Guard Skill

Use this skill whenever an engineer, technical artist, release producer, or AI coding agent asks
whether a game patch, PR, asset drop, localization bundle, or Jira Fix Version is safe to ship across
PlayStation 5, Xbox Series S|X, Nintendo Switch, iOS, or Steam Deck.

## Mandatory Execution Order

1. **Budget Aggregation Gate (`audit-milestone-budgets`)**
   - Always call `audit-milestone-budgets` first with `projectKey`, `fixVersion`, and `targetPlatforms`.
   - Flag any platform returning `CERT_REJECT_RISK` (hard ceiling breach) or `CERT_WARN` (>= 85% utilization).
   - Always cite the exact `topOffenders` Jira ticket keys (e.g., `GAME-101`, `GAME-102`) and remaining headroom (negative MB/variants).

2. **Platform Certification Matrix Gate (`evaluate-platform-cert-checklist`)**
   - Call `evaluate-platform-cert-checklist` for the same `projectKey`, `fixVersion`, and `platforms`.
   - Separate blocking failures by authority (`SONY_TRC`, `XBOX_XR`, `NINTENDO_LOTCHECK`, `APPLE_IOS`, `VALVE_STEAM_DECK`).
   - Confirm whether `waiverChainIntegrity.valid` is `true`; escalate immediately if tampered.

3. **Localization Placeholder & UI Overflow Gate (`validate-localization-safety`)**
   - Whenever a ticket modifies dialogue, HUD strings, store descriptions, or formatting tokens, call `validate-localization-safety`.
   - Block merge on any `CRITICAL` violation (`PLACEHOLDER_MISMATCH`, `MISSING_KEY`, `UNBALANCED_MARKUP`, `UI_OVERFLOW_HARD_CAP`).

4. **Auditable Waivers (`log-cert-waiver`)**
   - Never fabricate or silently bypass a failed gate.
   - Only call `log-cert-waiver` when a human Release Producer explicitly approves an exception with a concrete rationale (>= 12 chars) and optional expiry ISO date.

5. **1-Click Demo Seeding (`seed-demo-milestone`)**
   - If the workspace has no milestone data yet and the user asks for a demo or walkthrough, offer or invoke `seed-demo-milestone` to populate the deterministic `Patch 1.4.0` failure scenario.

## Output Discipline

- Always report the exact `overallVerdict` (`CERT_PASS`, `CERT_WARN`, or `CERT_REJECT_RISK`) and SHA-256 `auditDigest` returned by the deterministic Forge engine.
- Never estimate or alter VRAM/OTA sums manually; trust only the tool's computed numbers and reference `references/platform-caps.md` for hardware limits.
