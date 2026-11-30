# Codegeist 2026 Devpost Submission Draft — CertGate MCP

> **SSOT Baseline:** Commit `7495bad` · Forge Production **`v2.7.0`** (`development v2.9.0`) · **`Runs on Atlassian`** eligible · `45` automated unit and manifest-schema tests (`8` test files) · `19` platform & studio release gates (`18` mandatory platform gates + `1` studio UA gate) · `5` MCP/Rovo tools · `0` external network egress.

---

## 1. Devpost Form Metadata (Copy-Paste Fields)

- **Project Name:** `CertGate MCP`
- **Elevator Pitch / Tagline (`59 / 60 chars`):**
  `Deterministic Game Cert (XR/TRC/Lotcheck/OTA) Guard for MCP`
- **Main Category:** `Apps for Specialized Industries`
- **Bonus Prize Categories:**
  - `Best App with Atlassian MCP`
  - `Best Agents`
- **Built With:** `atlassian-forge`, `jira-cloud`, `rovo-agent`, `rovo-mcp`, `rovo-skill`, `forge-ui-kit`, `forge-kvs`, `typescript`, `react`, `vitest`, `nodejs`
- **Public GitHub Repository:** `https://github.com/tejo1990/certgate-mcp`
- **Forge Installation / Distribution Link:** `[Paste Public Sharing URL generated from Atlassian Developer Console → CertGate MCP → Distribution]`
  *(Author reminder: paste the public `https://developer.atlassian.com/console/install/...` sharing URL, not the owner-only console management link.)*
- **Demo Video URL (YouTube, `< 5:00`):** `[Paste Public YouTube URL recorded from docs/01_demo_video_script.md (target 4:20–4:35)]`
- **Privacy Policy & Terms:**
  - `https://github.com/tejo1990/certgate-mcp/blob/main/PRIVACY.md`
  - `https://github.com/tejo1990/certgate-mcp/blob/main/TERMS.md`

---

## 2. Devpost Project Story (Copy-Paste Body)

### Inspiration

Shipping a modern cross-platform game or LiveOps patch means clearing five unforgiving platform gates at the same time: **PlayStation 5**, **Xbox Series S|X (Series S parity)**, **Nintendo Switch**, **Apple iOS**, and **Steam Deck Verified**.

When a single certification check fails late in QA—such as save-corruption recovery, Xbox network privileges, a broken German localization placeholder crashing the HUD, or a **Unified Memory (`VRAM + RAM`)** overflow on shared-pool consoles—the 4–7 business day platform review queue resets. For mid-size and AAA studios alike, a single queue reset routinely burns **tens of thousands of dollars in extended QA/engineering crunch and slips launch windows by 2–4 weeks**. On mobile, crossing Apple's **default `200 MB` cellular download prompt threshold (`Ask If Over 200 MB`)** triggers a Wi-Fi wall that directly hurts user-acquisition install conversion.

Yet teams still track these hard physical and compliance boundaries in scattered spreadsheets, ad-hoc Slack threads, and stale Jira comments—while console vendor NDAs strictly prohibit uploading proprietary TRC/Lotcheck status data to third-party external SaaS servers.

We built **CertGate MCP** to align directly with Codegeist 2026's theme—*"Build with context. Ship with confidence."*—by turning Atlassian Jira, Rovo, and Atlassian Managed MCP into a single, **100% deterministic, zero-egress certification source of truth** that runs completely inside Atlassian Forge (`Runs on Atlassian` eligible).

---

### What It Does

**CertGate MCP** unites four deterministic TypeScript certification engines inside Atlassian Forge (`nodejs24.x` + tenant-isolated `@forge/kvs`) and exposes the **exact same bit-for-bit SHA-256 verifiable truth** across four developer and producer surfaces:

1. **Native Jira Cloud UI Kit (`jira:projectPage` + `jira:issuePanel`)**
   - **`CertGate Readiness` Project Page:** Displays a **5-Platform Executive Readiness Matrix** (`PS5`, `Xbox S|X`, `Nintendo Switch`, `iOS`, `Steam Deck`), live **Milestone Fix Version switcher**, per-metric progress bars, platform-scoped **Top Offender Tickets** (automatically excluding memory-saving optimization tickets with negative deltas), **1-Click SHA-256 Waiver signing**, and an **Immutable SHA-256 Waiver Audit Ledger**.
   - **`CertGate MCP` Issue Panel:** Auto-resolves each ticket's real Jira Fix Version and summary via `api.asUser().requestJira`, lets engineers log per-ticket VRAM/RAM/OTA/shader deltas without cross-milestone pollution, and shows linked certification rule statuses (`VERIFIED`, `WAIVED`, `MISSING_SIGNOFF`, `FAILED`, `IN_PROGRESS`, `MISSING`) and localization violations right on the ticket.

2. **Native Rovo Agent & Reusable Skill (`rovo:agent` + `rovo:skill` — *Best Agents*)**
   - Ships **`Release Cert Producer`** (`rovo:agent`) paired with **`certgate-release-guard`** (`rovo:skill`, backed by `skills/certgate-release-guard/SKILL.md` and `references/platform-caps.md`) and 5 deterministic Forge actions.
   - Instead of guessing megabytes or hallucinating compliance statuses, Rovo calls the deterministic Forge engine, cites offending Jira keys and exact negative headroom, prints the matching 64-character SHA-256 `auditDigest`, and **refuses to sign waivers without explicit human approval and written rationale (`>= 12 chars`)**.

3. **External IDE Coding Agents via Atlassian Managed MCP (`rovo:mcp` + Open-Source `SKILL.md` — *Best App with Atlassian MCP*)**
   - Exposes all 5 deterministic Forge actions through **`rovo:mcp`** (`https://mcp.atlassian.com/v2/mcp` or the direct app-scoped endpoint `https://mcp.atlassian.com/forge/117b3b2f-0dd9-4f8d-b835-6b41dc836426`) over OAuth 2.1.
   - Paired with our open-source repository [`SKILL.md`](../SKILL.md), coding agents in **Claude Code**, **Cursor**, **Codex**, and **Antigravity** automatically run live Jira budget, platform certification, and localization safety checks **before opening a Pull Request**—appending a tamper-evident `[CertGate MCP]` SHA-256 receipt right to the PR description.

4. **Four Deterministic Certification Engines (`src/engine/` & `src/jira/`)**
   - **Unified Memory & OTA Budget Guard (`audit-milestone-budgets`):** Aggregates `vramDeltaMb`, `ramDeltaMb`, `packageSizeDeltaMb`, and `shaderVariantDelta` from live Jira labels/ADF descriptions (`KB`/`MB`/`GB` scaling while ignoring prose cap phrases) merged cleanly with Forge KVS. Enforces **combined Unified Memory (`VRAM + RAM`) ceilings**—**base PS5 `12,800 MB` (`12.5 GB`)**, **Xbox Series S parity `8,000 MB`**, **Switch `3,200 MB`**, **Steam Deck `14,000 MB`**—alongside VRAM/RAM sub-pool caps, shader ceilings, and Apple's default `200 MB` cellular OTA prompt threshold.
   - **19-Rule Platform & Studio Release Matrix (`evaluate-platform-cert-checklist`):** Evaluates `19` platform & studio release gates (`18` mandatory platform gates + `1` iOS `200 MB` cellular OTA studio UA gate):
     - **Official public Microsoft Learn Xbox GDK XR IDs:** `XR-045`, `XR-046` (16-char Modern Gamertag + Unicode), `XR-055` (200 GS cap), `XR-074`.
     - **Public Valve Steamworks & Apple App Store guideline keys:** `SDV-001`–`004` (`1280×800`, `>= 9px` min / `12px+` recommended legibility), `IOS-ATT-EULA` (`5.1.1(v)` / `5.1.2` / `PrivacyInfo.xcprivacy`), `IOS-BG-001`, plus studio UA gate `IOS-OTA-200`.
     - **NDA-Safe Studio Compliance Templates:** Explicit template placeholders for Sony PS5 (`PS5-SAVE-01`, `PS5-CTRL-02`, `PS5-SUSP-03`, `PS5-NET-04`) and Nintendo Switch (`NSW-SLEEP-01`, `NSW-SAVE-02`, `NSW-CTRL-03`, `NSW-LEGAL-04`) with zero proprietary SDK/NDA symbols, keeping confidential rule packs 100% inside tenant-isolated Forge KVS.
   - **Localization Placeholder & UI Overflow Guard (`validate-localization-safety`):** Validates `{0}`, `{name}`, `%s`, `%d`, `%1$s`, `%dms`, `%dpx`, `%dx%d`, and `{0}%s` placeholder parity—while ignoring escaped `%%`, `{{`/`}}`, and ordinary percentages (`+20% damage`, `50%off`, `{0}%off`). Catches `\n`/`<br>` newline mismatches, unbalanced rich-text markup (`<color>`, `<a href="...">`, `<span class="...">`, self-closing `<sprite name="...">`, and case-sensitive inline gamepad glyphs like `<b>Press <B></b>`), hard `maxChars` ceilings, and `de`/`ru` `1.35x` UI expansion ratios.
   - **Fail-Closed SHA-256 Waiver Hash Chain (`log-cert-waiver`):** Chains every executive exception via `sha256(previousHash + canonicalPayload)`, binds `approverAccountId` strictly from platform-signed Forge invocation context (`context.accountId` / `context.principal.accountId`), verifies expiry timestamps, and **fails closed across the entire chain** if any record or hash link is tampered with.

---

### How We Built It

```text
+------------------------------------------------------------------------------+
|                         CONSUMERS (4 SURFACES)                               |
|  [Jira Project Page]   [Jira Issue Panel]   [Rovo Agent + Skill]  [IDE MCP]  |
|   (Forge UI Kit 2)      (Forge UI Kit 2)    (Release Cert Prod.) (Cursor/CC) |
+-----------+---------------------+--------------------+-----------------+-----+
            |                     |                    |                 |
            v                     v                    v                 v
+------------------------------------------------------------------------------+
|                ATLASSIAN FORGE RUNTIME (nodejs24.x — ZERO EGRESS)            |
|                                                                              |
|  1. Zero-Trust AuthZ Gate (`src/jira/liveSync.ts` — api.asUser() ONLY)       |
|     - GET /rest/api/3/mypermissions (fail-closed BEFORE any KVS access)      |
|       * Reads  -> require BROWSE_PROJECTS                                    |
|       * Writes -> require EDIT_ISSUES or ADMINISTER_PROJECTS                 |
|     - POST /rest/api/3/search/jql (nextPageToken pagination, 200-issue cap)  |
|     - GET /rest/api/3/issue/{key}?fields=fixVersions,summary                 |
|                                                                              |
|  2. Pure Deterministic TypeScript Engine (`src/engine/*` — Zero @forge/llm)  |
|     - budgets.ts (Unified Memory VRAM+RAM conservation, KB/MB/GB, SHA-256)   |
|     - certRules.ts + certChecklist.ts (19 gates, Confluence /wiki/ sign-off) |
|     - localization.ts (Placeholders, markup, gamepad glyphs, 1.35x overflow) |
|     - waivers.ts (Chained SHA-256 ledger, fail-closed tamper verification)   |
|     - jiraMerge.ts (ADF + label extraction, non-destructive KVS merge)       |
|                                                                              |
|  3. Tenant-Isolated Persistence (`@forge/kvs`, `storage:app` + `read:jira-work`)
+------------------------------------------------------------------------------+
```

- **100% `Runs on Atlassian` Eligible (`production v2.7.0`):** `manifest.yml` declares only `storage:app` and `read:jira-work` with zero `external:` or `fetch:` permissions and zero `@forge/llm` dependencies. All computation, cryptography (`node:crypto` SHA-256), and storage execute inside Atlassian's serverless Forge runtime.
- **Strict `api.asUser()`-Only Architecture:** Zero `api.asApp()` calls or escalations exist anywhere in the codebase. Every resolver and Rovo/MCP action verifies caller project permissions via `GET /rest/api/3/mypermissions` before touching Forge KVS, eliminating cross-project data leakage even if an AI agent supplies an unauthorized `projectKey`.
- **Non-Spoofable Identity Attribution:** Waiver signing rejects untrusted `payload` / `payload.context` fields and reads caller identity strictly from the second platform-signed Forge invocation parameter (`context.accountId` / `context.principal.accountId`).
- **Deterministic Test Suite:** Verified with `45` automated unit and official `@forge/manifest` schema tests across `8` test files (`npm run typecheck` 0 errors, `forge lint` 0 issues).

---

### Challenges We Ran Into

1. **Respecting Console Vendor NDAs Without Sacrificing Real-World Utility:** Sony TRC and Nintendo Lotcheck clause numbers and internal SDK APIs are strictly NDA-confidential. We solved this by pairing verifiable public specifications (Microsoft Learn Xbox GDK XR, Valve Steam Deck Verified guidelines, Apple App Store Review Guidelines) with **NDA-safe Studio Compliance Templates** for PS5 and Switch—and keeping all studio data inside tenant-isolated Forge KVS with zero external egress (`Runs on Atlassian`).
2. **Preventing AI/MCP Privilege Escalation & Identity Spoofing:** External MCP clients and LLM agents pass untrusted tool payloads. Early security reviews showed that falling back to `api.asApp()` or `payload.context.accountId` could let a caller read another project's KVS state or forge waiver attribution. We hardened every path to `api.asUser()`-only fail-closed `GET /rest/api/3/mypermissions` checks and strict platform-signed invocation `context` attribution.
3. **Real Game-UI Localization & Shared-Memory Edge Cases:** Game localization strings mix C#/Unity placeholders (`{0}`, `{{escaped}}`), printf tokens with unit suffixes (`%dms`, `%dpx`, `%dx%d`), percentage copy (`+20% damage`, `50%off`, `{0}%off`), HTML/TextMeshPro attributes (`<a href="...">`, `<sprite name="coin">`), and inline button icons (`<b>Press <B></b>`). Similarly, Switch and Xbox Series S fail on combined `VRAM + RAM` Unified Memory even when individual sub-pools look green. We built dedicated deterministic parsers and clamping conservation math covered by targeted regression tests.
4. **Atlassian `2027-01-05` `app.rovo` Manifest Transition:** While preparing for Atlassian's upcoming January 5, 2027 `app.rovo` enforcement, `@forge/cli@16.0.0` / `@forge/manifest@13.9.1` still rejects `app.rovo` (`additionalProperties: false`). We verified `rovo:skill` naming bounds (`<= 55` chars) in `tests/manifest.test.ts` and documented the exact ready-to-paste `app.rovo` upgrade snippet in [`README.md`](../README.md).

---

### Accomplishments That We're Proud Of

- **`Runs on Atlassian` Eligible Production Build (`v2.7.0`):** Zero external network calls, zero `@forge/llm` billing, minimal scopes (`storage:app`, `read:jira-work`), and zero external database hosting costs.
- **Bit-for-Bit Identical Determinism Across 4 Surfaces:** Running an audit in the Jira UI, inside Rovo `Release Cert Producer`, or from Claude Code / Cursor via Atlassian Managed MCP produces the **exact same 64-character SHA-256 `auditDigest`**.
- **Verified End-to-End on Live Jira Cloud (`v2.9.0` dev / `v2.7.0` prod):** Confirmed live `mypermissions` + `search/jql` sync, 1-click Patch 1.4.0 demo seeding (with 2-click overwrite protection for user data/waivers), live `SDV-001` SHA-256 waiver signing flipping the Steam Deck card from `RISK` to `PASS`, and `0` Forge UI Kit console errors.
- **Rigorous Verification Discipline:** `45` automated unit and `@forge/manifest` schema tests passing across `8` test files, plus 7 independent adversarial code/security/UI/domain audits converging to **0 Tier-A blockers**.

---

### What We Learned

- **Deterministic Engines Unlock Trustworthy AI Agents:** LLMs are great at orchestrating developer workflows and summarizing remediation steps, but terrible at summing memory deltas or enforcing binary compliance gates. Pairing `rovo:agent`, `rovo:skill`, and `rovo:mcp` with a pure TypeScript deterministic engine and SHA-256 receipts gives studios both AI ergonomics and audit-grade certainty.
- **Zero-Trust Starts Before Storage Reads:** In multi-project Jira Cloud workspaces, validating `GET /rest/api/3/mypermissions` *before* reading Forge KVS—and never falling back to `api.asApp()`—is essential whenever tools are exposed to external MCP clients.

---

### What's Next for CertGate MCP

- **Atlassian Marketplace Listing (`Runs on Atlassian`):** Publish CertGate MCP with the official `Runs on Atlassian` trust badge and adopt the `app.rovo` manifest block as soon as `@forge/cli` rolls out schema support ahead of January 5, 2027.
- **Automated CI/CD Build Telemetry Ingestion:** Add lightweight Unreal Engine / Unity post-build reporters that attach verified VRAM, shader-variant, and OTA package deltas directly to Jira Fix Version tickets.
- **Studio-Customizable NDA Rule Packs:** Let release managers import internal TRC/Lotcheck checklist templates directly into tenant-isolated Forge KVS without ever exposing confidential clauses outside their Atlassian site.

---

## 3. Target Track Alignment Matrix

| Target Track | Why CertGate MCP Fits | Verifiable Implementation Artifacts |
| :--- | :--- | :--- |
| **Main: Apps for Specialized Industries** *(Game Studios & LiveOps Engineering)* | Solves an industry-specific vertical bottleneck—console certification queue resets (PS5, Xbox Series S\|X, Switch, Steam Deck), Unified Memory (`VRAM + RAM`) physics, iOS `200 MB` cellular OTA conversion walls, game localization crash bugs, and NDA-safe studio templates. | [`src/engine/budgets.ts`](../src/engine/budgets.ts), [`src/engine/certRules.ts`](../src/engine/certRules.ts), [`src/engine/localization.ts`](../src/engine/localization.ts), [`src/frontend/projectPage.tsx`](../src/frontend/projectPage.tsx) |
| **Bonus: Best App with Atlassian MCP** | Exposes all 5 deterministic Forge actions via `rovo:mcp` on `https://mcp.atlassian.com/v2/mcp` (and `/forge/117b3b2f-0dd9-4f8d-b835-6b41dc836426`) with strict OAuth 2.1 `api.asUser()` enforcement, paired with an open-source IDE [`SKILL.md`](../SKILL.md) and setup guide for Claude Code, Cursor, Codex, and Antigravity. | [`manifest.yml`](../manifest.yml) (`rovo:mcp`), [`SKILL.md`](../SKILL.md), [`docs/02_external_mcp_guide.md`](./02_external_mcp_guide.md), [`src/actions/index.ts`](../src/actions/index.ts) |
| **Bonus: Best Agents** | Ships a production-hardened native Rovo Agent (`Release Cert Producer`) bound to a reusable `rovo:skill` (`certgate-release-guard`) and deterministic Forge actions with non-spoofable SHA-256 receipts and strict human-in-the-loop waiver guardrails. | [`manifest.yml`](../manifest.yml) (`rovo:agent`, `rovo:skill`), [`skills/certgate-release-guard/SKILL.md`](../skills/certgate-release-guard/SKILL.md), [`skills/certgate-release-guard/references/platform-caps.md`](../skills/certgate-release-guard/references/platform-caps.md) |

---

## 4. Judging Criteria Coverage Map (`5 × 20%`)

| Judging Criterion (20%) | Key Evidence Judges Can Verify Directly |
| :--- | :--- |
| **Technological Implementation (20%)** | `Runs on Atlassian` eligible (`prod v2.7.0`, zero egress, zero `@forge/llm`), `api.asUser()`-only fail-closed `mypermissions` + `search/jql` sync, Unified Memory conservation math, SHA-256 hash-chained waivers, `45` passing tests across `8` test files including `@forge/manifest` validation. |
| **Design (20%)** | Native Forge UI Kit 2 (`jira:projectPage` + `jira:issuePanel`) with 5-Platform Executive Readiness Cards, Fix Version switcher, progress bars, inline 1-Click SHA-256 Waiver signing, and zero-clutter visual hierarchy verified live at `1280×800` with `0` console errors. |
| **Potential Impact (20%)** | Directly prevents 2–4 week launch slips and tens of thousands of dollars in QA/dev crunch from console cert queue resets and iOS `200 MB` cellular OTA install walls, while shifting certification checks left into developer IDEs before PR merge. |
| **Innovation (20%)** | Bridges Jira UI, Rovo Agent/Skill, and external IDE coding agents (`rovo:mcp` + open-source `SKILL.md`) over one deterministic SHA-256 certification engine while solving console NDA barriers via tenant-isolated Forge KVS templates. |
| **Presentation (20%)** | Tight 4m 30s live walkthrough ([`docs/01_demo_video_script.md`](./01_demo_video_script.md)), transparent `PRIVACY.md` / `TERMS.md` / `MIT LICENSE`, copy-paste IDE MCP guide ([`docs/02_external_mcp_guide.md`](./02_external_mcp_guide.md)), and 60-second judge quickstart below. |

---

## 5. Judge Testing Instructions (Copy-Paste into Devpost "Try It Out")

You can evaluate **CertGate MCP** end-to-end in under 2 minutes with zero CLI setup:

1. **Install the App:** Open the provided Forge App Distribution sharing link and install **CertGate MCP** onto any Jira Cloud site (or a free 90-day Atlassian Rovo demo site).
2. **Open Project Page & Seed the Patch 1.4.0 Scenario (1 Click):**
   - Navigate to any Jira project (for example, `GAME`) and select **Apps → `CertGate Readiness`** in the left sidebar.
   - If prompted on first visit, click **Allow access** to grant Forge `api.asUser()` consent for `read:jira-work`.
   - Click **`Seed Patch 1.4 Cert Failure Demo`**. Within 1 second, the 5-platform executive matrix populates:
     - **Xbox S\|X (`XR`):** `PASS` (`4,022 / 8,000 MB` Unified Memory, all 4 Microsoft GDK XR gates verified)
     - **Switch (`Lotcheck`):** `RISK` (`4,022 / 3,200 MB` Unified Memory overflow caught even though VRAM `2,340/2,400` and RAM `1,682/2,048` pass sub-pool caps)
     - **iOS (`200MB OTA`):** `RISK` (`224 / 200 MB` cellular OTA threshold + `12,820 / 10,000` shaders)
     - **PS5 (`TRC`) & Steam Deck:** `RISK` (blocking compliance gates)
3. **Test 1-Click Fail-Closed SHA-256 Waiver Signing:**
   - Under **1. Blocking Certification Gates**, click **`Log SHA-256 Waiver for SDV-001`**, keep or enter a rationale (`>= 12 chars`), and click **`Sign & Append SHA-256 Waiver`**.
   - Observe the 64-character chained SHA-256 `recordHash`, the **`Immutable SHA-256 Waiver Audit Ledger`** (`CHAIN INTACT`, attributed to your authenticated Atlassian `accountId`), and the **Steam Deck** executive card flipping live from **`RISK`** to **`PASS`**.
4. **Test the Jira Issue Panel & Live Fix Version Sync:**
   - Open any issue in the same project (optional: add label `XR-046` or `vram:+160mb` and mark it `Done`) and open the **`CertGate MCP`** Issue Panel to inspect linked rule pills and save per-ticket hardware/OTA deltas scoped to that issue's Fix Version.
5. **Test Rovo Agent (`Best Agents`):**
   - Click **`Ask Rovo`** → select **`Release Cert Producer`** → run starter prompts:
     - *"Audit Patch 1.4.0 VRAM, RAM, and iOS 200 MB OTA budgets for project GAME."*
     - *"Validate localization placeholders and German UI overflow for ticket GAME-104."*
   - Verify that the returned `auditDigest` matches the Jira dashboard's SHA-256 digest bit-for-bit.
6. **Test External IDE Coding Agent (`Best App with Atlassian MCP`):**
   - As site admin, enable **Atlassian Admin → Apps → Sites → `<your-site>` → Connected apps → CertGate MCP → Details → Expose tools to MCP-compatible apps**.
   - Connect Claude Code or Cursor to `https://mcp.atlassian.com/v2/mcp` (or `https://mcp.atlassian.com/forge/117b3b2f-0dd9-4f8d-b835-6b41dc836426`) via OAuth 2.1 using [`docs/02_external_mcp_guide.md`](./02_external_mcp_guide.md) and [`SKILL.md`](../SKILL.md), then run a pre-merge budget/cert audit from your IDE.
