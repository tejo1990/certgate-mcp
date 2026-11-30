# Codegeist 2026 Demo Video Script — CertGate MCP (4m 30s)

- **Target Runtime:** `4:20 – 4:35` (strictly under Devpost's 5:00 ceiling)
- **Theme Alignment:** *"Build with context. Ship with confidence."*
- **Target Tracks:**
  - Main Track: **Apps for Specialized Industries** (Game Studios & LiveOps Engineering)
  - Bonus Track 1: **Best App with Atlassian MCP** (`rovo:mcp` + open-source `SKILL.md`)
  - Bonus Track 2: **Best Agents** (`rovo:agent` + `rovo:skill` + `action`)
- **Judging Rubric Coverage (5 × 20%):**
  1. *Potential Impact (20%)* → Opening 30s console cert queue-reset crunch (2–4 week launch slip, tens of thousands of dollars in QA/dev burn) + iOS 200 MB cellular UA wall hook
  2. *Design (20%)* → 5-Platform Executive Readiness Matrix cards + inline 1-Click SHA-256 Waiver signing + Issue Panel
  3. *Technological Implementation (20%)* → `Runs on Atlassian` zero egress, user-permission-scoped Jira Cloud `/rest/api/3/mypermissions` + `/rest/api/3/search/jql` sync (fail-closed on `401/403/NEEDS_AUTHENTICATION`, zero KVS fallback leak), Unified Memory (`VRAM + RAM`) physics modeling, non-spoofable fail-closed SHA-256 waiver chain, 42 passing tests
  4. *Innovation (20%)* → Bridging Jira + Rovo Agent + IDE coding agents (`rovo:mcp` + `SKILL.md`) over one deterministic certification engine with NDA-safe studio templates
  5. *Presentation (20%)* → Crisp English narration, zero fluff, live browser + IDE evidence

---

## Pre-Recording 2-Minute Setup Checklist

1. Open **Jira Cloud** (`https://<your-site>.atlassian.net`) in Chrome at `1920×1080` (`100%` or `110%` zoom, clean bookmarks bar hidden).
2. In your **`Game Studio` (`GAME`)** project, create **1 live Jira ticket `GAME-1`** titled *"Verify Xbox Gamertag Unicode Rendering"*, status **`Done`**, label **`XR-046`** (and NO budget delta labels and NO conflicting Fix Version).
   - *Why `XR-046` with `0 MB` delta?* `XR-046` is already `VERIFIED` in the Patch 1.4.0 demo seed, so `GAME-1` proves genuine live Jira Cloud sync (`JIRA SYNC: LIVE_PROJECT_FALLBACK (1 live)`) **without** altering the exact `Patch 1.4.0` numbers (`224/200 MB` iOS OTA, `4,022/3,200 MB` Switch Unified Memory) or erasing any of the 4 blocking gates (`PS5-SAVE-01`, `NSW-SAVE-02`, `IOS-OTA-200`, `SDV-001`)!
3. Confirm **Atlassian Admin → Apps → Sites → Connected apps → CertGate MCP → Expose tools to MCP-compatible apps** is toggled **ON**.
4. Open 3 tabs ready to switch cleanly:
   - **Tab 1:** Jira `GAME` → **`CertGate Readiness`** Project Page (freshly seeded with `Patch 1.4.0`, zero waivers yet so `SDV-001` is ready to waive live on camera).
   - **Tab 2:** Jira `GAME` → real live ticket **`GAME-1`** with the **`CertGate MCP`** Issue Panel expanded (showing linked `XR-046: VERIFIED` lozenge and live editable VRAM/RAM/OTA/Shader fields).
   - **Tab 3:** IDE (Claude Code / Cursor) showing `SKILL.md` + connected to `https://mcp.atlassian.com/v2/mcp`.

---

## Timestamped Script & Shot List

### [0:00 – 0:30] Hook: The Console Certification & Mobile OTA Trap *(Impact)*
- **Visual:** Clean title slide or split graphic showing 5 platform badges (`PS5 TRC Templates`, `Xbox GDK XR`, `Nintendo Lotcheck Templates`, `iOS 200 MB OTA`, `Steam Deck Verified`) with a red `CERT REJECTED — QUEUE RESET` stamp, then fast cut to Jira `GAME` space.
- **Narration (~75 words):**
  > "For game studios shipping across PlayStation 5, Xbox, Nintendo Switch, iOS, and Steam Deck, failing a single console certification check—like save-corruption recovery or Xbox network privileges—resets a four-to-seven business day review queue, burning tens of thousands of dollars in extended QA crunch and slipping launch by two to four weeks. Meanwhile on iOS, crossing Apple's default 200-megabyte cellular download prompt hurts mobile install conversion. Meet **CertGate MCP**—a deterministic certification gate built 100% on Atlassian Forge."

---

### [0:30 – 1:30] Live Jira UI Kit: 5-Platform Executive Matrix & Unified Memory Catch *(Design + Tech)*
- **Visual:** Tab 1 (`CertGate Readiness` in Jira). Click **`Seed Patch 1.4 Cert Failure Demo`** (1 click). Slowly pan down across:
  1. Top status pills: `BUDGET: CERT_REJECT_RISK`, `CERT MATRIX: CERT_REJECT_RISK`, `WAIVER CHAIN: SHA-256 VERIFIED (0)`, and **`JIRA SYNC: LIVE_PROJECT_FALLBACK (1 live)`**.
  2. **Section 0 — 5-Platform Executive Readiness Matrix Cards**: Point cursor at:
     - `Xbox S|X (XR): PASS` (`XR-045`, `XR-046`, `XR-055`, `XR-074` all verified + Unified Memory `4,022/8,000 MB` PASS)
     - `iOS (200MB OTA): RISK` (`Peak: 12820/10000 variants (128%)`, `Budget (3 breach)` — shaders, VRAM, and `224/200 MB` default cellular OTA)
     - `Switch (Lotcheck): RISK` (`Peak: 4022/3200 MB (126%)`, `Budget (1 breach)`)
     - `PS5 (TRC): RISK` (`1 blocked`: `PS5-SAVE-01`)
     - `Steam Deck: RISK` (`1 blocked`: `SDV-001`)
  3. Scroll briefly to **Section 2 (Budget Progress Bars)** & **Section 3 (Top Offender Tickets)**: Highlight `GAME-101` pushing iOS OTA to `224 / 200 MB` (`-24 MB` headroom), **Nintendo Switch Unified Memory (`VRAM + RAM`) hitting `4,022 / 3,200 MB` (`-822 MB` headroom)** even though VRAM (`2,340/2,400`) and RAM (`1,682/2,048`) stay under sub-pool limits, and note that memory-saving optimization ticket `GAME-105` (`-120 MB VRAM`) is excluded from offenders.
- **Narration (~150 words):**
  > "Inside Jira, CertGate MCP renders a native Forge UI Kit Project Page. With one click—and merged automatically with live Jira issues via `api.asUser().requestJira` against Jira Cloud's `/rest/api/3/search/jql` API—producers get an instant five-platform executive readiness matrix.
  >
  > Look at Patch 1.4.0 right now: Xbox passes all four official Microsoft GDK XR gates and stays well under its 8-gigabyte Series S parity pool. iOS breaches three ceilings—128% shader variants, Jetsam VRAM, and 224 megabytes against Apple's default 200-megabyte cellular OTA threshold. And look at Nintendo Switch: VRAM alone is 2,340 megabytes and RAM alone is 1,682 megabytes—both under their sub-pool limits. Because CertGate enforces real **Unified Memory (`VRAM + RAM`)** ceilings—3.2 gigabytes on Switch, 8 on Xbox Series S, 12.5 on base PS5, 14 on Steam Deck—it catches the 4,022-megabyte combined overflow and ranks the exact offender tickets: `GAME-101` and `GAME-102`."

*(Quick 8-second switch to Tab 2: real Jira issue `GAME-1` showing the **CertGate MCP Issue Panel** with linked `XR-046: VERIFIED` lozenge and editable VRAM/RAM/OTA/Shader inputs.)*

---

### [1:30 – 2:15] Live 1-Click Fail-Closed SHA-256 Waiver Chain *(Design + Innovation)*
- **Visual:** Back on Tab 1, **Section 1 — Blocking Certification Gates & 1-Click SHA-256 Waivers**.
  1. Point to the 4 blocking cards: `PS5-SAVE-01` (NDA-safe PS5 Studio Template `FAILED`), `NSW-SAVE-02` (NDA-safe Switch Studio Template `MISSING`), `IOS-OTA-200` (Studio cellular UA gate `FAILED`), and `SDV-001` (Steam Deck glyph parity `IN_PROGRESS`).
  2. Click **`Log SHA-256 Waiver for SDV-001`**.
  3. Show the inline producer sign-off form (rationale >= 12 chars, optional ISO expiry).
  4. Click **`Sign & Append SHA-256 Waiver`**.
  5. **Money shot:** Watch the confirmation banner print the 64-character `recordHash`, the **`Immutable SHA-256 Waiver Audit Ledger`** appear, `WAIVER CHAIN` flip to `SHA-256 VERIFIED (1)`, and scroll slightly up to show the **`Steam Deck` summary card flip live from red `RISK` to green `PASS`!**
- **Narration (~110 words):**
  > "Because Sony TRC and Nintendo Lotcheck clause IDs are NDA-confidential, CertGate ships NDA-safe studio templates alongside official public Xbox GDK XR and Steam Deck Verified rules—so confidential compliance packs stay 100% inside your tenant's Forge KVS.
  >
  > When a producer makes a deliberate executive call—like deferring Steam Deck glyphs to a Patch 1.4.1 hotfix—clicking **Log SHA-256 Waiver** binds the waiver strictly to the authenticated Atlassian account ID and appends a hash-chained SHA-256 record. If the chain is ever tampered with, verification fails closed. Instantly, `SDV-001` clears, the audit ledger updates, and our Steam Deck executive card flips live from `RISK` to `PASS`."

---

### [2:15 – 3:10] Native Rovo Agent (`Release Cert Producer`) & `rovo:skill` *(Best Agents)*
- **Visual:** Click **`Ask Rovo`** at top-right of Jira. Select **`Release Cert Producer`**.
  1. Click starter prompt: *"Audit Patch 1.4.0 VRAM, RAM, and iOS 200 MB OTA budgets for project GAME."*
  2. Show Rovo invoking the deterministic Forge action (`audit-milestone-budgets`) governed by `certgate-release-guard` (`rovo:skill`) and replying with exact MB math, offending tickets (`GAME-101`, `GAME-102`), and the exact **SHA-256 `auditDigest`**.
  3. Follow up with: *"Validate localization placeholders and German UI overflow for ticket GAME-104."*
  4. Show Rovo calling `validate-localization-safety`, catching:
     - German `PLACEHOLDER_MISMATCH` (`{damage}` replaced with `%d` → runtime crash risk)
     - Japanese `UNBALANCED_MARKUP` (unclosed `<color=#FF4400>` TextMeshPro tag)
     - German `UI_OVERFLOW_HARD_CAP` (exceeding 32-char HUD banner cap) + newline mismatch.
- **Narration (~125 words):**
  > "Next, let's test **Best Agents**. CertGate MCP ships a custom **`rovo:agent`**, **Release Cert Producer**, paired with a reusable **`rovo:skill`** and five deterministic Forge actions.
  >
  > When I ask Rovo to audit Patch 1.4.0 budgets, it doesn't hallucinate or guess megabytes—it invokes our deterministic Forge engine and returns the exact offender tickets and a verifiable SHA-256 audit digest matching our Jira dashboard bit-for-bit.
  >
  > When I ask Rovo to audit localization ticket `GAME-104`, our deterministic engine catches three crash-and-layout bugs immediately—without false positives on ordinary English percentages like '+20% damage': a German `{damage}` to `%d` placeholder mismatch, an unclosed Japanese rich-text `<color>` tag, and a German HUD banner overflowing its 32-character cap."

---

### [3:10 – 4:00] External IDE Coding Agent via `rovo:mcp` + Open-Source `SKILL.md` *(Best App with Atlassian MCP)*
- **Visual:** Switch to Tab 3 (IDE — Claude Code / Cursor).
  1. Briefly show [`SKILL.md`](../SKILL.md) (5 seconds) and `.cursor/mcp.json` / `/mcp` connected to **`https://mcp.atlassian.com/v2/mcp`** (or the direct app-scoped `/forge/<appId>` endpoint) via OAuth 2.1 (after enabling the site admin Connected Apps MCP toggle).
  2. Run a live pre-merge prompt in the IDE agent:
     > *"Before I open a PR for Patch 1.4.0 in project GAME, run CertGate MCP `audit-milestone-budgets` and `evaluate-platform-cert-checklist` and block merge if any platform is at risk."*
  3. Show the IDE agent calling Atlassian Managed MCP (`rovo:mcp`) directly, receiving `CERT_REJECT_RISK`, listing `GAME-101`, `GAME-102`, `PS5-SAVE-01`, and `NSW-SAVE-02`, and formatting the SHA-256 `[CertGate MCP]` PR gate receipt.
- **Narration (~115 words):**
  > "Finally, certification shouldn't wait until QA week—it belongs inside the developer's IDE before code ever merges.
  >
  > Because CertGate exposes all five actions through Forge's **`rovo:mcp`** module, once a site admin enables external MCP tool exposure in Connected Apps, any MCP-compatible coding agent—like Claude Code or Cursor—connects directly to `https://mcp.atlassian.com/v2/mcp` over OAuth 2.1. Paired with our open-source **`SKILL.md`**, the developer's coding agent runs the exact same live Jira budget and platform-cert audit before opening a pull request—blocking broken shaders, oversized audio banks, or malformed localization strings at commit time, with a tamper-evident SHA-256 receipt attached right to the PR."

---

### [4:00 – 4:30] Architecture Proof & Closing *(Tech Quality + Presentation)*
- **Visual:** Quick glance at terminal / slide showing:
  - `manifest.yml` (`rovo:mcp`, `rovo:agent`, `rovo:skill`, `action`, `jira:issuePanel`, `jira:projectPage`)
  - `vitest run` (`42/42 passed`, including official `@forge/manifest` validation)
  - `forge deploy -e production` output line: **`eligible for the Runs on Atlassian program`**
- **Narration (~75 words):**
  > "Under the hood, CertGate MCP is 100% **`Runs on Atlassian`** eligible: zero external network egress, zero `@forge/llm` token billing, pure deterministic TypeScript with real Unified Memory ceilings, fail-closed Jira Cloud permission checks & JQL sync, SHA-256 waiver chains, and 42 automated unit and manifest-schema tests.
  >
  > One deterministic certification source of truth—shared simultaneously across Jira UI, Rovo Agents, and your IDE coding agents via Atlassian MCP. Build with context. Ship every platform with confidence. Thanks for watching!"

---

## Devpost Project Tagline & Summary Blurb (Copy-Ready)

- **Tagline (<= 60 chars):** `Deterministic Game Cert (XR/TRC/Lotcheck/OTA) Guard for MCP`
- **Short Summary:** CertGate MCP helps game studios prevent costly 2–4 week console certification queue resets (official Xbox GDK XR, Steam Deck Verified, NDA-safe PS5/Switch Studio Templates) and iOS 200 MB cellular OTA conversion walls by uniting a 100% deterministic TypeScript + Unified Memory + fail-closed SHA-256 Forge engine across Jira UI Kit, a native Rovo Agent & Skill, and external IDE coding agents via `rovo:mcp` + open-source `SKILL.md` — with zero external egress (`Runs on Atlassian` eligible).
