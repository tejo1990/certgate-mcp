import { describe, expect, it } from 'vitest';
import {
  PLATFORM_BUDGET_CAPS,
  auditMilestoneBudgets,
  buildPatch14DemoSeed,
  normalizePlatforms
} from '../src/engine';

describe('auditMilestoneBudgets', () => {
  it('flags iOS 200 MB cellular OTA breach and Switch 3.2 GB VRAM breach on Patch 1.4 demo seed', () => {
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
    // 144 + (92 + 4 + 2 + 2 - 20) = 224 MB > 200 MB cap
    expect(iosOta.projectedTotal).toBe(224);
    expect(iosOta.hardCap).toBe(PLATFORM_BUDGET_CAPS.IOS.otaPackageCapMb);
    expect(iosOta.headroom).toBe(-24);
    expect(iosOta.topOffenders[0]?.issueKey).toBe('GAME-101');

    const sw = result.platforms.find((p) => p.platform === 'SWITCH')!;
    expect(sw.verdict).toBe('CERT_REJECT_RISK');
    expect(sw.breachedMetrics).toContain('vramMb');
    const swVram = sw.metrics.find((m) => m.metric === 'vramMb')!;
    // 2820 + (160 + 600 - 120) = 3460 MB > 3200 MB cap
    expect(swVram.projectedTotal).toBe(3460);
    expect(swVram.headroom).toBe(-260);
    expect(swVram.topOffenders[0]?.issueKey).toBe('GAME-102');

    const ps5 = result.platforms.find((p) => p.platform === 'PS5')!;
    expect(ps5.verdict).toBe('CERT_PASS');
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
