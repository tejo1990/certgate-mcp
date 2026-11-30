import { describe, expect, it } from 'vitest';
import {
  buildPatch14DemoSeed,
  extractPlaceholders,
  findUnbalancedMarkup,
  validateLocalizationSafety
} from '../src/engine';

describe('validateLocalizationSafety', () => {
  it('extracts brace and printf placeholders accurately while ignoring escaped %%', () => {
    expect(extractPlaceholders('Crit +{0:N0}%! Bonus 100%% for %1$s (%d pts) {hero_name}')).toEqual([
      '%1$s',
      '%d',
      '{0:N0}',
      '{hero_name}'
    ]);
  });

  it('detects unbalanced rich-text markup and permits balanced or self-closing tags', () => {
    expect(findUnbalancedMarkup('<color=#FF0000><b>Boss</b></color><br/>')).toBeNull();
    expect(findUnbalancedMarkup('<color=#FF0000>Boss')).toContain('Unclosed');
    expect(findUnbalancedMarkup('<b>Boss</i>')).toContain('Unexpected closing');
  });

  it('flags placeholder mismatch, unbalanced markup, newline mismatch, and UI hard-cap overflow in Patch 1.4 demo seed', () => {
    const seed = buildPatch14DemoSeed('GAME');
    const entries = seed.localeSamplesByIssue['GAME-104']!;
    const result = validateLocalizationSafety({
      issueKey: 'GAME-104',
      entries
    });

    expect(result.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(result.criticalCount).toBeGreaterThanOrEqual(3);

    const codes = result.violations.map((v) => `${v.key}:${v.locale}:${v.code}`);
    expect(codes).toContain('combat.crit_hit:de:PLACEHOLDER_MISMATCH');
    expect(codes).toContain('combat.crit_hit:ja:UNBALANCED_MARKUP');
    expect(codes).toContain('hud.boss_enrage_banner:de:NEWLINE_PARITY_MISMATCH');
    expect(codes).toContain('hud.boss_enrage_banner:de:UI_OVERFLOW_HARD_CAP');
  });

  it('returns CERT_PASS on clean multi-locale entries with preserved placeholders and safe lengths', () => {
    const result = validateLocalizationSafety({
      issueKey: 'GAME-205',
      requiredLocales: ['en', 'ko', 'ja', 'de'],
      entries: [
        {
          key: 'shop.bundle_price',
          maxChars: 48,
          translations: {
            en: 'Buy {item} for {price} Gold',
            ko: '{price} 골드로 {item} 구매',
            ja: '{item}を{price}ゴールドで購入',
            de: '{item} für {price} Gold kaufen'
          }
        }
      ]
    });

    expect(result.overallVerdict).toBe('CERT_PASS');
    expect(result.violations).toHaveLength(0);
    expect(result.auditDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('flags missing required locale and German >1.35x expansion ceiling warning', () => {
    const result = validateLocalizationSafety({
      issueKey: 'GAME-206',
      requiredLocales: ['en', 'ko', 'de'],
      entries: [
        {
          key: 'menu.settings_audio',
          translations: {
            en: 'Master Audio Volume',
            de: 'Hauptlautstärkeeinstellungen für alle Spielkanäle'
          }
        }
      ]
    });

    expect(result.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(result.violations.some((v) => v.locale === 'ko' && v.code === 'MISSING_KEY')).toBe(true);
    expect(
      result.violations.some(
        (v) => v.locale === 'de' && v.code === 'UI_EXPANSION_CEILING_EXCEEDED'
      )
    ).toBe(true);
  });

  it('does not falsely treat ordinary English percentages (+20% damage, 100% critical, 50% off) as printf placeholders', () => {
    expect(extractPlaceholders('+20% damage, 100% critical, 50% off, 25% faster')).toEqual([]);

    const result = validateLocalizationSafety({
      issueKey: 'GAME-207',
      requiredLocales: ['en', 'ko', 'ja', 'de'],
      entries: [
        {
          key: 'buff.berserk_desc',
          maxChars: 48,
          translations: {
            en: 'Grants +20% damage and 50% faster reload',
            ko: '피해량 +20% 및 재장전 속도 50% 증가',
            ja: 'ダメージ+20%、リロード速度50%上昇',
            de: 'Gewährt +20% Schaden und 50% schnelleres Nachladen'
          }
        }
      ]
    });

    expect(result.violations.filter((v) => v.code === 'PLACEHOLDER_MISMATCH')).toEqual([]);
  });

  it('ignores no-space percentages (50%off, 100%crit), escaped C# braces ({{0}}), and inline gamepad prompt tokens (<A>, <LT>)', () => {
    expect(
      extractPlaceholders('Sale 50%off! 20%up / 20%down / 100%crit / 10%sec / literal {{0}}')
    ).toEqual([]);
    expect(findUnbalancedMarkup('Press <A> to jump and hold <LT> to aim')).toBeNull();
    expect(findUnbalancedMarkup('<b>Press <A></b> to jump')).toBeNull();
    // Explicit paired uppercase tags are still validated strictly
    expect(findUnbalancedMarkup('<B>Bold</B>')).toBeNull();
    expect(findUnbalancedMarkup('<color=#FF0000>Press <A>')).toContain('Unclosed');

    const result = validateLocalizationSafety({
      issueKey: 'GAME-208',
      requiredLocales: ['en', 'ko', 'ja', 'de'],
      entries: [
        {
          key: 'tutorial.jump_prompt',
          maxChars: 48,
          translations: {
            en: 'Hold <LT> and press <A> for 50%off boost',
            ko: '<LT>를 누르고 <A>를 눌러 50%off 부스트',
            ja: '<LT>を押して<A>で50%offブースト',
            de: '<LT> halten und <A> drücken für 50%off Schub'
          }
        }
      ]
    });

    expect(result.overallVerdict).toBe('CERT_PASS');
    expect(result.violations).toEqual([]);
  });

  it('handles space-separated HTML/TMP tag attributes (<a href="...">, <span class="...">, <sprite name="coin">) and placeholder-prefixed percentages ({0}%off, {bonus}%crit)', () => {
    expect(
      extractPlaceholders('Deal {0}%off, +{bonus}%crit, {pct}%up, {val}%sec, {dmg}%dmg')
    ).toEqual(['{0}', '{bonus}', '{dmg}', '{pct}', '{val}']);

    expect(
      findUnbalancedMarkup(
        'Read <a href="https://example.com/terms">Terms</a> and <span class="crit">100</span> <sprite name="coin"> <icon name="gold" />'
      )
    ).toBeNull();
    expect(findUnbalancedMarkup('<a href="https://example.com/terms">Unclosed link')).toContain(
      'Unclosed'
    );

    const result = validateLocalizationSafety({
      issueKey: 'GAME-209',
      requiredLocales: ['en', 'ko', 'ja', 'de'],
      entries: [
        {
          key: 'store.promo_link',
          maxChars: 36,
          translations: {
            en: '<a href="https://example.com/sale">{0}%off</a> <sprite name="coin">',
            ko: '<a href="https://example.com/sale">{0}%off</a> <sprite name="coin">',
            ja: '<a href="https://example.com/sale">{0}%off</a> <sprite name="coin">',
            de: '<a href="https://example.com/sale">{0}%off</a> <sprite name="coin">'
          }
        }
      ]
    });

    expect(result.overallVerdict).toBe('CERT_PASS');
    expect(result.violations).toEqual([]);
  });

  it('permits case-sensitive gamepad buttons inside lowercase tags (<b>Press <B></b>) and catches real printf tokens adjacent to braces ({0}%s, {level}%d)', () => {
    expect(findUnbalancedMarkup('<b>Press <B> to cancel</b>')).toBeNull();
    expect(findUnbalancedMarkup('<a href="https://example.com">Press <A></a>')).toBeNull();
    expect(extractPlaceholders('{0}%s and {level}%d')).toEqual(['%d', '%s', '{0}', '{level}']);

    // Dropped %s in German translation for "{0}%s" MUST trigger PLACEHOLDER_MISMATCH
    const mismatchRes = validateLocalizationSafety({
      issueKey: 'GAME-210',
      requiredLocales: ['en', 'de'],
      entries: [
        {
          key: 'hud.rank_suffix',
          translations: {
            en: '<b>Press <B></b>: {0}%s',
            de: '<b>Drücke <B></b>: {0}'
          }
        }
      ]
    });
    expect(mismatchRes.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(mismatchRes.violations.some((v) => v.code === 'PLACEHOLDER_MISMATCH')).toBe(true);
    expect(mismatchRes.violations.some((v) => v.code === 'UNBALANCED_MARKUP')).toBe(false);

    // Real printf tokens with unit suffixes (%dms, %dpx, %dMB, %dx%d) MUST be extracted accurately
    expect(extractPlaceholders('Latency: %dms | Width: %dpx | Size: %dMB | Grid: %dx%d')).toEqual([
      '%d',
      '%d',
      '%d',
      '%d',
      '%d'
    ]);
    const unitDropRes = validateLocalizationSafety({
      issueKey: 'GAME-211',
      requiredLocales: ['en', 'de'],
      entries: [
        {
          key: 'net.latency',
          translations: {
            en: 'Latency: %dms',
            de: 'Latenz: 0ms'
          }
        }
      ]
    });
    expect(unitDropRes.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(unitDropRes.violations.some((v) => v.code === 'PLACEHOLDER_MISMATCH')).toBe(true);
  });
});
