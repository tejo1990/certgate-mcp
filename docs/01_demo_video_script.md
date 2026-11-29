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
  3. *Technological Implementation (20%)* → `Runs on Atlassian` zero egress, live Jira Cloud `/rest/api/3/search/jql` sync, Unified Memory (`VRAM + RAM`) hardware physics modeling, deterministic TypeScript + SHA-256 hash chain, 28 passing tests
  4. *Innovation (20%)* → Bridging Jira + Rovo Agent + IDE coding agents (`rovo:mcp` + `SKILL.md`) over one deterministic certification engine
  5. *Presentation (20%)* → Crisp English narration, zero fluff, live browser + IDE evidence

---

## Pre-Recording 2-Minute Setup Checklist

1. Open **Jira Cloud** (`https://one-atlas-idmf.atlassian.net`) in Chrome at `1920×1080` (`100%` or `110%` zoom, clean bookmarks bar hidden).
2. Use a dedicated **`Game Studio` (`GAME`)** project containing 1 real live Jira ticket (e.g., `GAME-1`: *"Boss Cutscene Audio Compression"*, labels: `ota:+25mb`, `LOT-002`, status: `Done`, description containing a Confluence link) so `JIRA SYNC` displays live issues during recording.
3. Open 3 tabs ready to switch cleanly:
   - **Tab 1:** Jira `GAME` → **`CertGate Readiness`** Project Page (freshly seeded with `Patch 1.4.0`, zero waivers yet so `SDV-001` is ready to waive live on camera).
   - **Tab 2:** Jira `GAME` → **`GAME-104`** (or a live ticket) with the **`CertGate MCP`** Issue Panel visible.
   - **Tab 3:** IDE (VS Code / Cursor / Claude Code) showing `SKILL.md` + connected to `https://mcp.atlassian.com/v2/mcp`.
4. Close Slack/notifications; verify microphone input levels; test clicking `Seed Patch 1.4 Cert Failure Demo` once before recording.

---

## Timestamped Script & Shot List

### [0:00 – 0:30] Hook: The Console Certification & Mobile OTA Trap *(Impact)*
- **Visual:** Clean title slide or split graphic showing 5 platform badges (`PS5 TRC`, `Xbox XR`, `Nintendo Lotcheck`, `iOS 200 MB OTA`, `Steam Deck Verified`) with a red `CERT REJECTED — QUEUE RESET` stamp, then fast cut to Jira `GAME` space.
- **Narration (~75 words):**
  > "For game studios shipping across PlayStation 5, Xbox, Nintendo Switch, iOS, and Steam Deck, failing a single console certification rule—like Sony TRC save-corruption recovery or Nintendo Lotcheck—resets a four-to-seven business day review queue, burning tens of thousands of dollars in extended QA crunch and slipping launch by two to four weeks. Meanwhile on iOS, crossing Apple's default 200-megabyte cellular download prompt hurts mobile install conversion. Yet teams still track these ceilings across scattered spreadsheets. Meet **CertGate MCP**—a deterministic certification gate built 100% on Atlassian Forge."

---

### [0:30 – 1:30] Live Jira UI Kit: 5-Platform Executive Matrix & Unified Memory Catch *(Design + Tech)*
- **Visual:** Tab 1 (`CertGate Readiness` in Jira). Click **`Seed Patch 1.4 Cert Failure Demo`** (1 click). Slowly pan down across:
  1. Top status pills: `BUDGET: CERT_REJECT_RISK`, `CERT MATRIX: CERT_REJECT_RISK`, `WAIVER CHAIN: SHA-256 VERIFIED (0)`, and **`JIRA SYNC: LIVE_PROJECT_FALLBACK`**.
  2. **Section 0 — 5-Platform Executive Readiness Matrix Cards**: Point cursor at `Xbox S|X: PASS`, `iOS (200MB OTA): RISK (114% / 112%)`, `Switch (Lotcheck): RISK (126%)`, `PS5 (TRC): RISK`, `Steam Deck: RISK`.
  3. Scroll briefly to **Section 2 (Budget Progress Bars)** & **Section 3 (Top Offender Tickets)**: Highlight `GAME-101` pushing iOS to `224 / 200 MB` (`-24 MB` headroom) and **Nintendo Switch Unified Memory (`VRAM + RAM`) hitting `4,022 / 3,200 MB` (`-822 MB` headroom)** even though VRAM (`2,340/2,400`) and RAM (`1,682/2,048`) stayed below individual sub-pool limits!
- **Narration (~150 words):**
  > "Inside Jira, CertGate MCP renders a native Forge UI Kit Project Page. With one click—or automatically synced from live Jira issues via `asApp().requestJira` against Jira Cloud's `/rest/api/3/search/jql` API—producers get an instant five-platform executive readiness matrix.
  >
  > Look at Patch 1.4.0 right now: Xbox Series S parity passes, but iOS crosses Apple's default 200-megabyte cellular OTA threshold at 224 megabytes. Even more importantly, look at Nintendo Switch: VRAM alone is 2,340 megabytes and RAM alone is 1,682 megabytes—both under their sub-pool limits. A naive checker would miss that. Because CertGate models real **Unified Memory** (`VRAM + RAM`) pools—3.2 gigabytes on Switch, 8 on Xbox Series S, 13.5 on PS5, 14 on Steam Deck—it catches the 4,022-megabyte combined overflow and ranks the exact offender tickets: `GAME-101` and `GAME-102`.
  >
  > Engineers also see the **CertGate MCP Issue Panel** inside each ticket to log asset deltas—or feed measurements straight from CI or IDE coding agents."

*(Quick 5-second flash of Tab 2: Issue Panel showing budget delta inputs & linked cert lozenges.)*

---

### [1:30 – 2:15] Live 1-Click SHA-256 Waiver Chain *(Design + Innovation)*
- **Visual:** Back on Tab 1, **Section 1 — Blocking Certification Gates & 1-Click SHA-256 Waivers**.
  1. Point to the blocking cards: `TRC-R4070` (PS5 save-corruption `FAILED`), `LOT-002` (Nintendo atomic save `MISSING`), `IOS-OTA-200` (`FAILED`), and `SDV-001` (Steam Deck glyph parity `IN_PROGRESS`).
  2. Click **`Log SHA-256 Waiver for SDV-001`**.
  3. Show the inline producer sign-off form (rationale >= 12 chars pre-filled/edited, optional ISO expiry).
  4. Click **`Sign & Append SHA-256 Waiver`**.
  5. **Money shot:** Watch the confirmation banner print the 64-character `recordHash`, the **`Immutable SHA-256 Waiver Audit Ledger`** appear, `WAIVER CHAIN` flip to `SHA-256 VERIFIED (1)`, and scroll slightly up to show the **`Steam Deck` summary card flip live from red `RISK` to green `PASS`!**
- **Narration (~105 words):**
  > "Sometimes a release producer makes a deliberate executive call—for example, deferring Steam Deck controller glyphs to a Patch 1.4.1 day-one hotfix. In spreadsheets, exceptions vanish without accountability.
  >
  > In CertGate MCP, clicking **Log SHA-256 Waiver** opens an auditable producer sign-off form requiring a concrete rationale. The moment I sign it, Forge KVS appends a hash-chained record linking to the previous SHA-256 digest. Any tampering breaks chain verification. Instantly, `SDV-001` clears from the blocking queue, the immutable audit ledger updates, and our Steam Deck executive card flips live from `RISK` to `PASS`."

---

### [2:15 – 3:10] Native Rovo Agent (`Release Cert Producer`) & `rovo:skill` *(Best Agents)*
- **Visual:** Click **`Ask Rovo`** (`Rovo에게 질문하기`) at top-right of Jira. Select **`Release Cert Producer`**.
  1. Click starter prompt: *"Audit Patch 1.4.0 VRAM, RAM, and iOS 200 MB OTA budgets for project GAME."*
  2. Show Rovo invoking the deterministic Forge action (`audit-milestone-budgets`) governed by `certgate-release-guard` (`rovo:skill`) and replying with exact MB math, offending tickets (`GAME-101`, `GAME-102`), and the exact **SHA-256 `auditDigest`**.
  3. Follow up with: *"Validate localization placeholders and German UI overflow for ticket GAME-104."*
  4. Show Rovo calling `validate-localization-safety`, catching:
     - German `PLACEHOLDER_MISMATCH` (`{damage}` replaced with `%d` → runtime crash risk)
     - Japanese `UNBALANCED_MARKUP` (unclosed `<color=#FF4400>` TextMeshPro tag)
     - German `UI_OVERFLOW_HARD_CAP` (exceeding 32-char HUD banner cap) + newline mismatch.
- **Narration (~130 words):**
  > "Next, let's test **Best Agents**. CertGate MCP ships a custom **`rovo:agent`**, **Release Cert Producer**, paired with a reusable **`rovo:skill`** and five deterministic Forge actions.
  >
  > When I ask Rovo to audit Patch 1.4.0 budgets, it doesn't hallucinate or guess megabytes—it calls our deterministic Forge engine and returns the exact offender tickets and a verifiable SHA-256 audit digest matching our Jira dashboard bit-for-bit.
  >
  > Even better, watch what happens when I ask Rovo to audit localization ticket `GAME-104`. Our deterministic engine immediately catches three crash-and-cert bugs a human reviewer easily misses: a German translation replacing `{damage}` with `%d`, an unclosed Japanese rich-text `<color>` tag, and a German HUD banner overflowing its 32-character cap."

---

### [3:10 – 4:00] External IDE Coding Agent via `rovo:mcp` + Open-Source `SKILL.md` *(Best App with Atlassian MCP)*
- **Visual:** Switch to Tab 3 (IDE — Claude Code / Cursor).
  1. Briefly show [`SKILL.md`](../SKILL.md) (5 seconds) and `.cursor/mcp.json` / `/mcp` connected to **`https://mcp.atlassian.com/v2/mcp`** via OAuth 2.1.
  2. Run a live pre-merge prompt in the IDE agent:
     > *"Before I open a PR for Patch 1.4.0 in project GAME, run CertGate MCP `audit-milestone-budgets` and `evaluate-platform-cert-checklist` and block merge if any platform is at risk."*
  3. Show the IDE agent calling Atlassian Managed MCP (`rovo:mcp`) directly, receiving `CERT_REJECT_RISK`, listing `GAME-101`, `GAME-102`, `TRC-R4070`, and `LOT-002`, and formatting the SHA-256 `[CertGate MCP]` PR gate receipt.
- **Narration (~115 words):**
  > "Finally, certification shouldn't wait until QA week—it belongs inside the developer's IDE before code ever merges.
  >
  > Because CertGate exposes all five actions through Forge's **`rovo:mcp`** module, any MCP-compatible coding agent—like Claude Code or Cursor—connects directly to Atlassian's managed endpoint at `https://mcp.atlassian.com/v2/mcp` using OAuth 2.1. Paired with our open-source **`SKILL.md`**, the developer's coding agent runs the exact same live Jira budget and TRC/Lotcheck audit before opening a pull request—blocking broken shaders, oversized audio banks, or malformed localization strings at commit time, with a tamper-evident SHA-256 receipt attached right to the PR."

---

### [4:00 – 4:30] Architecture Proof & Closing *(Tech Quality + Presentation)*
- **Visual:** Quick glance at terminal / slide showing:
  - `manifest.yml` (`rovo:mcp`, `rovo:agent`, `rovo:skill`, `action`, `jira:issuePanel`, `jira:projectPage`)
  - `vitest run` (`28/28 passed`, including official `@forge/manifest` validation)
  - `forge deploy` output line: **`eligible for the Runs on Atlassian program`**
- **Narration (~75 words):**
  > "Under the hood, CertGate MCP is 100% **`Runs on Atlassian`** eligible: zero external network egress, zero `@forge/llm` token billing, pure deterministic TypeScript with real Unified Memory ceilings and canonical SHA-256 verification, live Jira Cloud JQL sync, and 28 automated unit and manifest-schema tests.
  >
  > One deterministic certification source of truth—shared simultaneously across Jira UI, Rovo Agents, and your IDE coding agents via Atlassian MCP. Build with context. Ship every platform with confidence. Thanks for watching!"

---

## Devpost Project Tagline & Summary Blurb (Copy-Ready)

- **Tagline (<= 60 chars):** `Deterministic Game Cert (TRC/Lotcheck/OTA) Guard for Rovo MCP`
- **Short Summary:** CertGate MCP helps game studios prevent costly 2–4 week console certification rejections (PS5 TRC, Xbox XR, Nintendo Lotcheck, Steam Deck Verified) and iOS 200 MB cellular OTA conversion walls by uniting a 100% deterministic TypeScript + Unified Memory + SHA-256 Forge engine across Jira UI Kit, a native Rovo Agent & Skill, and external IDE coding agents via `rovo:mcp` + open-source `SKILL.md` — with zero external egress (`Runs on Atlassian` eligible).
