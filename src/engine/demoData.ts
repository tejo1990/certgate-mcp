import { ALL_PLATFORMS, type CertGateProjectState } from './types';

export const DEMO_FIX_VERSION = 'Patch 1.4.0';

/**
 * Deterministic 1-click "Patch 1.4 Cert Failure Demo" dataset for 30-second judge testing.
 * Triggers:
 *  - iOS 200 MB default cellular OTA threshold breach (224 MB / 200 MB) + VRAM/Shader breaches
 *  - Nintendo Switch 3.2 GB Unified Memory (VRAM + RAM) breach (4,022 MB / 3,200 MB),
 *    even though individual VRAM (2,340/2,400) and RAM (1,682/2,048) stay under sub-pool caps
 *  - PS5-SAVE-01 QA failure + NSW-SAVE-02 missing evidence + IOS-OTA-200 failure + SDV-001 in-progress
 *  - Localization placeholder mismatch (de), unbalanced TMP tag (ja), and hard-cap UI overflow (de)
 */
export function buildPatch14DemoSeed(
  projectKey: string,
  timestampIso: string = '2026-12-01T00:00:00.000Z'
): CertGateProjectState {
  const key = projectKey.trim().toUpperCase() || 'GAME';

  return {
    projectKey: key,
    fixVersion: DEMO_FIX_VERSION,
    targetPlatforms: [...ALL_PLATFORMS],
    baseline: {
      projectKey: key,
      fixVersion: DEMO_FIX_VERSION,
      baseVramMb: 1700,
      baseRamMb: 1200,
      basePackageSizeMb: 144,
      baseShaderVariants: 9100
    },
    tickets: [
      {
        issueKey: `${key}-101`,
        summary: '4K Boss Cinematics & Uncompressed Stereo Bank',
        fixVersion: DEMO_FIX_VERSION,
        vramDeltaMb: 160,
        ramDeltaMb: 110,
        packageSizeDeltaMb: 92,
        shaderVariantDelta: 120,
        updatedAt: timestampIso
      },
      {
        issueKey: `${key}-102`,
        summary: 'Volumetric Fog & Dynamic Shadow Cascade Pass',
        fixVersion: DEMO_FIX_VERSION,
        vramDeltaMb: 600,
        ramDeltaMb: 420,
        packageSizeDeltaMb: 4,
        shaderVariantDelta: 4200,
        updatedAt: timestampIso
      },
      {
        issueKey: `${key}-103`,
        summary: 'Cloud Save Auto-Sync & Slot Migration Refactor',
        fixVersion: DEMO_FIX_VERSION,
        vramDeltaMb: 0,
        ramDeltaMb: 24,
        packageSizeDeltaMb: 2,
        shaderVariantDelta: 0,
        certRuleEvidence: {
          'PS5-SAVE-01': 'FAILED',
          'NSW-SAVE-02': 'MISSING',
          'SDV-001': 'IN_PROGRESS'
        },
        updatedAt: timestampIso
      },
      {
        issueKey: `${key}-104`,
        summary: 'Patch 1.4 Combat HUD & Store Localization Pack',
        fixVersion: DEMO_FIX_VERSION,
        vramDeltaMb: 0,
        ramDeltaMb: 8,
        packageSizeDeltaMb: 2,
        shaderVariantDelta: 0,
        updatedAt: timestampIso
      },
      {
        issueKey: `${key}-105`,
        summary: 'Foliage LOD Mesh Compression & Atlas Deduplication',
        fixVersion: DEMO_FIX_VERSION,
        vramDeltaMb: -120,
        ramDeltaMb: -80,
        packageSizeDeltaMb: -20,
        shaderVariantDelta: -600,
        updatedAt: timestampIso
      }
    ],
    evidence: [
      {
        ruleId: 'PS5-SAVE-01',
        fixVersion: DEMO_FIX_VERSION,
        status: 'FAILED',
        jiraIssueKeys: [`${key}-103`],
        notes: 'Corrupted save file caused freeze on PS5 title transition.'
      },
      {
        ruleId: 'PS5-CTRL-02',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-90`]
      },
      {
        ruleId: 'PS5-SUSP-03',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-91`]
      },
      {
        ruleId: 'PS5-NET-04',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-92`]
      },
      {
        ruleId: 'XR-045',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-93`],
        confluenceSignoffUrl: 'https://studio.atlassian.net/wiki/spaces/CERT/pages/1001/XR-045-Privileges'
      },
      {
        ruleId: 'XR-046',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-94`]
      },
      {
        ruleId: 'XR-055',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-95`]
      },
      {
        ruleId: 'XR-074',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-96`]
      },
      {
        ruleId: 'NSW-SLEEP-01',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-97`]
      },
      {
        ruleId: 'NSW-SAVE-02',
        fixVersion: DEMO_FIX_VERSION,
        status: 'MISSING',
        jiraIssueKeys: []
      },
      {
        ruleId: 'NSW-CTRL-03',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-98`]
      },
      {
        ruleId: 'NSW-LEGAL-04',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-99`],
        confluenceSignoffUrl: 'https://studio.atlassian.net/wiki/spaces/CERT/pages/1002/NSW-LEGAL-04'
      },
      {
        ruleId: 'IOS-OTA-200',
        fixVersion: DEMO_FIX_VERSION,
        status: 'FAILED',
        jiraIssueKeys: [`${key}-101`],
        notes: "Binary + initial bundle projected at 224 MB (> Apple's default 200 MB cellular OTA prompt threshold)."
      },
      {
        ruleId: 'IOS-ATT-EULA',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-100`],
        confluenceSignoffUrl: 'https://studio.atlassian.net/wiki/spaces/CERT/pages/1003/iOS-Privacy'
      },
      {
        ruleId: 'IOS-BG-001',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-100`]
      },
      {
        ruleId: 'SDV-001',
        fixVersion: DEMO_FIX_VERSION,
        status: 'IN_PROGRESS',
        jiraIssueKeys: [`${key}-103`]
      },
      {
        ruleId: 'SDV-002',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-104`]
      },
      {
        ruleId: 'SDV-003',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-105`]
      },
      {
        ruleId: 'SDV-004',
        fixVersion: DEMO_FIX_VERSION,
        status: 'VERIFIED',
        jiraIssueKeys: [`${key}-105`]
      }
    ],
    localeSamplesByIssue: {
      [`${key}-104`]: [
        {
          key: 'combat.crit_hit',
          maxChars: 48,
          translations: {
            en: '{player} dealt {damage} critical damage!',
            ko: '{player}님이 {damage} 치명타 피해를 입혔습니다!',
            ja: '<color=#FF4400>{player}は{damage}の会心ダメージを与えた！',
            de: '{player} verursacht %d kritischen Schaden!'
          }
        },
        {
          key: 'hud.boss_enrage_banner',
          maxChars: 32,
          translations: {
            en: 'Boss Enraged!\nDodge Now',
            ko: '보스 광폭화!\n지금 회피하세요',
            ja: 'ボスが激昂！\n今すぐ回避',
            de: 'Der Endgegner verfällt jetzt in blinde Raserei! Sofort ausweichen!'
          }
        }
      ]
    },
    waivers: [],
    seededDemo: true,
    updatedAt: timestampIso
  };
}
