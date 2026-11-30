import { describe, expect, it } from 'vitest';
import {
  PLATFORM_BUDGET_CAPS,
  auditMilestoneBudgets,
  buildPatch14DemoSeed,
  normalizePlatforms
} from '../src/engine';

describe('auditMilestoneBudgets', () => {
  it('flags iOS 200 MB cellular OTA breach and Switch 3.2 GB Unified Memory breach on Patch 1.4 demo seed', () => {
    const seed = buildPatch14DemoSeed('GAME');
    const result = auditMilestoneBudgets({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      targetPlatforms: seed.targetPlatforms,
      baseline: seed.baseline,
      tickets: seed.tickets
    });

    expect(result.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(result.evaluatedTicketCount).toBe(5);
    expect(result.auditDigest).toMatch(/^[a-f0-9]{64}$/);

    const ios = result.platforms.find((p) => p.platform === 'IOS')!;
    expect(ios.verdict).toBe('CERT_REJECT_RISK');
    expect(ios.breachedMetrics).toContain('packageSizeMb');
    const iosOta = ios.metrics.find((m) => m.metric === 'packageSizeMb')!;
    // 144 + (92 + 4 + 2 + 2 - 20) = 224 MB > 200 MB default cellular OTA threshold
    expect(iosOta.projectedTotal).toBe(224);
    expect(iosOta.hardCap).toBe(PLATFORM_BUDGET_CAPS.IOS.otaPackageCapMb);
    expect(iosOta.headroom).toBe(-24);
    expect(iosOta.topOffenders[0]?.issueKey).toBe('GAME-101');

    const sw = result.platforms.find((p) => p.platform === 'SWITCH')!;
    expect(sw.verdict).toBe('CERT_REJECT_RISK');
    // Individual VRAM (2,340/2,400) and RAM (1,682/2,048) stay under sub-pool caps,
    // while combined Unified Memory (4,022/3,200 MB) catches the real Switch OOM breach!
    expect(sw.breachedMetrics).toEqual(['unifiedMemoryMb']);
    const swVram = sw.metrics.find((m) => m.metric === 'vramMb')!;
    expect(swVram.projectedTotal).toBe(2340);
    expect(swVram.status).toBe('WARN');
    const swUnified = sw.metrics.find((m) => m.metric === 'unifiedMemoryMb')!;
    expect(swUnified.projectedTotal).toBe(4022);
    expect(swUnified.hardCap).toBe(3200);
    expect(swUnified.headroom).toBe(-822);
    expect(swUnified.topOffenders[0]?.issueKey).toBe('GAME-102');

    const ps5 = result.platforms.find((p) => p.platform === 'PS5')!;
    expect(ps5.verdict).toBe('CERT_PASS');
    const xbox = result.platforms.find((p) => p.platform === 'XBOX_SERIES')!;
    expect(xbox.verdict).toBe('CERT_PASS');

    // Pure optimization ticket GAME-105 (-120 MB VRAM, -20 MB OTA) must NOT appear in Top Offenders
    expect(result.topOffenderSummary.some((o) => o.issueKey === 'GAME-105')).toBe(false);
    expect(result.topOffenderSummary[0]?.issueKey).toBe('GAME-102');
  });

  it('catches Unified Memory (VRAM + RAM) overflow across PS5, Xbox Series S, Switch, and Steam Deck even when individual pools pass', () => {
    // Xbox Series S: VRAM cap 5,750 / RAM cap 3,500 / Unified cap 8,000
    // Projected: VRAM 5,000 (PASS) + RAM 3,200 (PASS) = 8,200 MB > 8,000 MB Unified (FAIL!)
    const xboxResult = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.6.0',
      targetPlatforms: ['XBOX_SERIES'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.6.0',
        baseVramMb: 4600,
        baseRamMb: 2800,
        basePackageSizeMb: 5000,
        baseShaderVariants: 10000
      },
      tickets: [
        {
          issueKey: 'GAME-401',
          summary: 'Open-world streaming buffers',
          fixVersion: '1.6.0',
          vramDeltaMb: 400,
          ramDeltaMb: 400,
          packageSizeDeltaMb: 50,
          shaderVariantDelta: 200,
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ]
    });
    const xbox = xboxResult.platforms[0]!;
    expect(xbox.verdict).toBe('CERT_REJECT_RISK');
    expect(xbox.breachedMetrics).toEqual(['unifiedMemoryMb']);
    expect(xbox.metrics.find((m) => m.metric === 'vramMb')?.status).toBe('WARN');
    expect(xbox.metrics.find((m) => m.metric === 'ramMb')?.status).toBe('WARN');
    const xboxUnified = xbox.metrics.find((m) => m.metric === 'unifiedMemoryMb')!;
    expect(xboxUnified.projectedTotal).toBe(8200);
    expect(xboxUnified.hardCap).toBe(8000);
    expect(xboxUnified.headroom).toBe(-200);

    // Base PS5 (12,800 MB / 12.5 GB unified) breaches at 13,000 MB while Steam Deck (14,000 MB) passes
    const ps5VsDeck = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.6.0',
      targetPlatforms: ['PS5', 'STEAM_DECK'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.6.0',
        baseVramMb: 8000,
        baseRamMb: 5000,
        basePackageSizeMb: 20000,
        baseShaderVariants: 15000
      },
      tickets: []
    });
    expect(PLATFORM_BUDGET_CAPS.PS5.unifiedMemoryCapMb).toBe(12800);
    expect(ps5VsDeck.platforms.find((p) => p.platform === 'PS5')?.breachedMetrics).toEqual([
      'unifiedMemoryMb'
    ]);
    expect(ps5VsDeck.platforms.find((p) => p.platform === 'STEAM_DECK')?.breachedMetrics).toEqual(
      []
    );

    // Above 14,000 MB breaches both PS5 and Steam Deck unified ceilings
    const highEnd = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.6.0',
      targetPlatforms: ['PS5', 'STEAM_DECK'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.6.0',
        baseVramMb: 9000,
        baseRamMb: 5200,
        basePackageSizeMb: 20000,
        baseShaderVariants: 15000
      },
      tickets: []
    });
    expect(highEnd.platforms.find((p) => p.platform === 'PS5')?.breachedMetrics).toEqual([
      'unifiedMemoryMb'
    ]);
    expect(highEnd.platforms.find((p) => p.platform === 'STEAM_DECK')?.breachedMetrics).toEqual([
      'unifiedMemoryMb'
    ]);
  });

  it('uses unrounded warn threshold (84.5% stays PASS) and keeps unified memory equal to clamped VRAM + RAM', () => {
    const result = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.6.1',
      targetPlatforms: ['IOS', 'SWITCH'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.6.1',
        baseVramMb: 100,
        baseRamMb: 1000,
        basePackageSizeMb: 169, // 169 / 200 = 0.845 (< 0.85 raw, must stay PASS even though round2 = 0.85)
        baseShaderVariants: 1000
      },
      tickets: [
        {
          issueKey: 'GAME-450',
          summary: 'Aggressive texture eviction',
          fixVersion: '1.6.1',
          vramDeltaMb: -200, // clamps VRAM to 0; must NOT subtract 100 MB from RAM in unifiedMemoryMb
          ramDeltaMb: 0,
          packageSizeDeltaMb: 0,
          shaderVariantDelta: 0,
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ]
    });

    const iosOta = result.platforms
      .find((p) => p.platform === 'IOS')!
      .metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(iosOta.status).toBe('PASS');

    const sw = result.platforms.find((p) => p.platform === 'SWITCH')!;
    const swVram = sw.metrics.find((m) => m.metric === 'vramMb')!;
    const swRam = sw.metrics.find((m) => m.metric === 'ramMb')!;
    const swUnified = sw.metrics.find((m) => m.metric === 'unifiedMemoryMb')!;
    expect(swVram.projectedTotal).toBe(0);
    expect(swRam.projectedTotal).toBe(1000);
    expect(swUnified.projectedTotal).toBe(1000);
  });

  it('produces identical SHA-256 auditDigest regardless of ticket insertion order', () => {
    const seed = buildPatch14DemoSeed('GAME');
    const forward = auditMilestoneBudgets({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      targetPlatforms: ['IOS', 'SWITCH', 'PS5'],
      baseline: seed.baseline,
      tickets: seed.tickets
    });
    const reversed = auditMilestoneBudgets({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      targetPlatforms: ['IOS', 'SWITCH', 'PS5'],
      baseline: seed.baseline,
      tickets: [...seed.tickets].reverse()
    });

    expect(forward.auditDigest).toBe(reversed.auditDigest);
    expect(forward.platforms).toEqual(reversed.platforms);
  });

  it('returns CERT_WARN when utilization is between 85% and 100% without breaching hard cap', () => {
    const result = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.5.0',
      targetPlatforms: ['IOS'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.5.0',
        baseVramMb: 1000,
        baseRamMb: 1000,
        basePackageSizeMb: 150,
        baseShaderVariants: 2000
      },
      tickets: [
        {
          issueKey: 'GAME-201',
          summary: 'Seasonal cosmetics bundle',
          fixVersion: '1.5.0',
          vramDeltaMb: 50,
          ramDeltaMb: 50,
          packageSizeDeltaMb: 30, // 180 / 200 = 0.90 >= 0.85 WARN
          shaderVariantDelta: 100,
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ]
    });

    expect(result.overallVerdict).toBe('CERT_WARN');
    const iosOta = result.platforms[0]!.metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(iosOta.status).toBe('WARN');
    expect(iosOta.utilizationRatio).toBe(0.9);
  });

  it('respects ticket-level targetPlatforms scoping and ignores other fixVersions', () => {
    const result = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.5.0',
      targetPlatforms: ['IOS', 'PS5'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.5.0',
        baseVramMb: 1000,
        baseRamMb: 1000,
        basePackageSizeMb: 120,
        baseShaderVariants: 1000
      },
      tickets: [
        {
          issueKey: 'GAME-301',
          summary: 'PS5-only 4K texture pack',
          fixVersion: '1.5.0',
          vramDeltaMb: 500,
          ramDeltaMb: 0,
          packageSizeDeltaMb: 400, // would breach iOS if unscoped
          shaderVariantDelta: 0,
          targetPlatforms: ['PS5'],
          updatedAt: '2026-12-01T00:00:00Z'
        },
        {
          issueKey: 'GAME-302',
          summary: 'Future patch ticket',
          fixVersion: '1.6.0',
          vramDeltaMb: 9000,
          ramDeltaMb: 9000,
          packageSizeDeltaMb: 500,
          shaderVariantDelta: 9000,
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ]
    });

    expect(result.evaluatedTicketCount).toBe(1);
    expect(result.overallVerdict).toBe('CERT_PASS');
    const iosOta = result.platforms
      .find((p) => p.platform === 'IOS')!
      .metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(iosOta.projectedTotal).toBe(120);

    // Auditing IOS alone must NOT include PS5-only ticket GAME-301 in topOffenderSummary
    const iosOnly = auditMilestoneBudgets({
      projectKey: 'GAME',
      fixVersion: '1.5.0',
      targetPlatforms: ['IOS'],
      baseline: {
        projectKey: 'GAME',
        fixVersion: '1.5.0',
        baseVramMb: 1000,
        baseRamMb: 1000,
        basePackageSizeMb: 120,
        baseShaderVariants: 1000
      },
      tickets: [
        {
          issueKey: 'GAME-301',
          summary: 'PS5-only 4K texture pack',
          fixVersion: '1.5.0',
          vramDeltaMb: 500,
          ramDeltaMb: 0,
          packageSizeDeltaMb: 400,
          shaderVariantDelta: 0,
          targetPlatforms: ['PS5'],
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ]
    });
    expect(iosOnly.topOffenderSummary).toEqual([]);
  });

  it('throws cleanly on unsupported platform or non-finite numbers', () => {
    expect(() => normalizePlatforms(['DREAMCAST'])).toThrow(/Unsupported platform/);
    expect(() =>
      auditMilestoneBudgets({
        projectKey: 'GAME',
        fixVersion: '1.0',
        targetPlatforms: ['PS5'],
        baseline: {
          projectKey: 'GAME',
          fixVersion: '1.0',
          baseVramMb: Number.NaN,
          baseRamMb: 100,
          basePackageSizeMb: 100,
          baseShaderVariants: 100
        },
        tickets: []
      })
    ).toThrow(/Invalid numeric value/);
  });
});
