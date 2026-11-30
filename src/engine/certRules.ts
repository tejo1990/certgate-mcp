import type { CertRuleDefinition, PlatformId } from './types';

/**
 * Platform & studio release certification gate catalog (19 gates total):
 * - Xbox GDK (`XR-045`, `XR-046`, `XR-055`, `XR-074`) use official Microsoft Learn Xbox Requirements IDs.
 * - Apple iOS (`IOS-ATT-EULA`, `IOS-BG-001`, plus studio UA gate `IOS-OTA-200`) and Valve Steam Deck
 *   Verified (`SDV-001`–`SDV-004`) are CertGate canonical keys mapped to public Apple App Store Review
 *   Guidelines (e.g., 5.1.1(v), 5.1.2, default 200 MB cellular prompt) and Steamworks Verified categories
 *   (Input, Display, Seamlessness, System Support).
 * - Sony PlayStation 5 TRC and Nintendo Switch Lotcheck official clause numbers are strictly
 *   NDA-confidential; CertGate ships explicit NDA-safe studio templates (`PS5-*`, `NSW-*`) so
 *   studios can map internal NDA clauses inside tenant-isolated Forge KVS with zero external egress.
 */
export const CERT_RULE_MATRIX: readonly CertRuleDefinition[] = [
  // Sony PlayStation 5 (NDA-Safe Studio TRC Templates)
  {
    ruleId: 'PS5-SAVE-01',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Save Data Corruption Recovery (Studio TRC Template)',
    requirement:
      'Detect corrupted save files cleanly, notify user without crashing/hanging, and offer safe recovery.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'PS5-CTRL-02',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'DualSense Disconnect & Reconnect Handling (Studio TRC Template)',
    requirement:
      'Pause active gameplay immediately on controller disconnection and resume cleanly upon reconnection.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'PS5-SUSP-03',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Rest Mode / Suspend-Resume Stability (Studio TRC Template)',
    requirement:
      'Survive OS Rest Mode suspend/resume cycles without audio desync, network deadlock, or crash.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'PS5-NET-04',
    platform: 'PS5',
    authority: 'SONY_TRC',
    title: 'Network Drop Graceful Recovery (Studio TRC Template)',
    requirement:
      'Handle mid-session LAN/PSN disconnection with clear user messaging and return to safe title state.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Microsoft Xbox Series S|X (Official Public Microsoft Learn GDK XR IDs)
  {
    ruleId: 'XR-045',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Xbox Network and Account Privileges',
    requirement:
      'Enforce XUserCheckPrivilege checks before multiplayer, UGC sharing, and cross-network communications.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-046',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Display Name and Gamerpic Rendering',
    requirement:
      'Display Modern or Classic Gamertag accurately with full Unicode support and up to 16-character Modern Gamertag rendering (12-char base + # + numeric suffix).',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-055',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Achievements and Gamerscore Attainability',
    requirement:
      'Verify achievement definitions, 200 GS single-achievement cap, and 100% attainability without softlocks.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'XR-074',
    platform: 'XBOX_SERIES',
    authority: 'XBOX_XR',
    title: 'Loss of Connectivity to Xbox and Partner Services',
    requirement:
      'Handle Xbox Network/partner disconnection, sleep/hibernate transitions, and reconnection gracefully without hangs.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Nintendo Switch (NDA-Safe Studio Lotcheck Templates)
  {
    ruleId: 'NSW-SLEEP-01',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Sleep Mode & Dock/Handheld Transition (Studio Lotcheck Template)',
    requirement:
      'Seamless resolution scaling and zero crash across repeated Dock/Handheld switches and Sleep wakeups.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'NSW-SAVE-02',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Atomic Save Commit & Power-Loss Warning (Studio Lotcheck Template)',
    requirement:
      'All save writes use atomic platform save-commit operations and display compliant save-icon warnings.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'NSW-CTRL-03',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Controller Reconnection Prompt on Detachment (Studio Lotcheck Template)',
    requirement:
      'Invoke the native controller pairing prompt cleanly when an active wireless controller detaches.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'NSW-LEGAL-04',
    platform: 'SWITCH',
    authority: 'NINTENDO_LOTCHECK',
    title: 'Age Rating, Legal & Terminology Compliance (Studio Lotcheck Template)',
    requirement:
      'Verified age-rating metadata, EULA accessibility, and strict hardware terminology compliance.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },

  // Apple iOS App Store (CertGate Canonical Keys Mapped to Public Apple Guidelines)
  {
    ruleId: 'IOS-OTA-200',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: '200 MB Cellular OTA UA Gate (Studio Policy)',
    requirement:
      "Keep initial iOS binary + bundle within Apple's default 200 MB cellular download prompt threshold ('Ask If Over 200 MB'). Studio mobile UA conversion gate (not an App Store 4 GB hard submission rejection cap).",
    requiresConfluenceSignoff: false,
    severity: 'STUDIO_RELEASE_GATE'
  },
  {
    ruleId: 'IOS-ATT-EULA',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: 'Privacy Manifest, ATT & Account Deletion',
    requirement:
      'PrivacyInfo.xcprivacy manifest, App Tracking Transparency prompt (Guideline 5.1.2), EULA, and in-app account deletion (Guideline 5.1.1(v)) verified.',
    requiresConfluenceSignoff: true,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'IOS-BG-001',
    platform: 'IOS',
    authority: 'APPLE_IOS',
    title: 'Background Interruption & Audio Session Recovery',
    requirement:
      'Survive incoming call, lock-screen, and background suspension without AVAudioSession lockup.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },

  // Valve Steam Deck Verified (CertGate Canonical Keys Mapped to Steamworks Categories)
  {
    ruleId: 'SDV-001',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'Controller Glyph Parity',
    requirement:
      'Display native Steam Deck controller glyphs throughout gameplay with zero stray mouse/keyboard prompts.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-002',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: '1280x800 Legible UI Typography',
    requirement:
      'All in-game UI text remains legible (>= 9px Steamworks absolute minimum; 12px+ recommended) at 1280x800 handheld resolution.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-003',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'Zero-Launcher Default Graphics Preset',
    requirement:
      'Launches directly into playable default graphics configuration without external mouse-only launchers.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  },
  {
    ruleId: 'SDV-004',
    platform: 'STEAM_DECK',
    authority: 'VALVE_STEAM_DECK',
    title: 'SteamOS Suspend-Resume Integrity',
    requirement:
      'Recovers cleanly from SteamOS power-button suspend/resume without audio crackle or shader freeze.',
    requiresConfluenceSignoff: false,
    severity: 'MANDATORY'
  }
];

export const CERT_RULE_BY_ID: ReadonlyMap<string, CertRuleDefinition> = new Map(
  CERT_RULE_MATRIX.map((rule) => [rule.ruleId, rule])
);

export function getRulesForPlatform(platform: PlatformId): CertRuleDefinition[] {
  return CERT_RULE_MATRIX.filter((rule) => rule.platform === platform);
}
