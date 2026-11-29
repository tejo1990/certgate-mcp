import { sha256Canonical } from './digest';
import type {
  GateVerdict,
  LocalizationAuditInput,
  LocalizationAuditResult,
  LocalizationViolation
} from './types';

export const DEFAULT_REQUIRED_LOCALES: readonly string[] = ['en', 'ko', 'ja', 'de'] as const;

export const LOCALE_EXPANSION_CEILINGS: Readonly<Record<string, number>> = {
  de: 1.35,
  ru: 1.35,
  fr: 1.25,
  es: 1.25,
  it: 1.25,
  'pt-BR': 1.25,
  pt: 1.25,
  ko: 1.15,
  ja: 1.15,
  'zh-Hans': 1.0,
  'zh-Hant': 1.0
};

/**
 * Extracts format placeholders across Unity/C# ({0}, {name}, {0:N2})
 * and Unreal/C printf (%s, %d, %.2f, %1$s) while ignoring escaped %% literals.
 */
export function extractPlaceholders(text: string): string[] {
  const tokens: string[] = [];
  // Strip escaped double-percent (%%) before matching printf specifiers
  const sanitized = text.replace(/%%/g, '');

  const braceRegex = /\{([a-zA-Z0-9_]+(?::[^}]+)?)\}/g;
  let match: RegExpExecArray | null;
  while ((match = braceRegex.exec(sanitized)) !== null) {
    tokens.push(`{${match[1]}}`);
  }

  // Do NOT include space (' ') in printf flags; otherwise ordinary English percentages like
  // "+20% damage" or "100% critical" falsely match "% d" / "% c".
  const printfRegex =
    /%(?:\d+\$)?[-+#0]*(?:\d+|\*)?(?:\.(?:\d+|\*))?(?:hh|h|ll|l|z|t)?[diuoxXfFeEgGaAcsp]/g;
  while ((match = printfRegex.exec(sanitized)) !== null) {
    tokens.push(match[0]);
  }

  return tokens.sort();
}

export function countLineBreaks(text: string): number {
  const normalized = text.replace(/\r\n/g, '\n');
  const literalNewlines = (normalized.match(/\n/g) ?? []).length;
  const escapedNewlines = (normalized.match(/\\n/g) ?? []).length;
  const brTags = (normalized.match(/<br\s*\/?>/gi) ?? []).length;
  return literalNewlines + escapedNewlines + brTags;
}

/**
 * Verifies balanced rich-text tags common in Unity TextMeshPro / Unreal RichTextBlock
 * (e.g., <color=#FF0000>...</color>, <b>...</b>, <i>...</i>).
 */
export function findUnbalancedMarkup(text: string): string | null {
  const stack: string[] = [];
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)(?:=[^>]*)?\s*(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(text)) !== null) {
    const isClosing = match[1] === '/';
    const tagName = (match[2] ?? '').toLowerCase();
    const isSelfClosing = match[3] === '/' || tagName === 'br' || tagName === 'sprite';

    if (isSelfClosing) continue;

    if (!isClosing) {
      stack.push(tagName);
    } else {
      const top = stack.pop();
      if (top !== tagName) {
        return `Unexpected closing </${tagName}>${top ? ` (expected </${top}>)` : ''}`;
      }
    }
  }

  if (stack.length > 0) {
    return `Unclosed tag(s): ${stack.map((t) => `<${t}>`).join(', ')}`;
  }
  return null;
}

function visibleTextLength(text: string): number {
  // Strip rich-text markup tags so layout checks measure rendered glyphs, not HTML/TMP tags
  return text.replace(/<\/?[a-zA-Z][^>]*>/g, '').trim().length;
}

function placeholderMultisetKey(tokens: string[]): string {
  return tokens.join(', ');
}

export function validateLocalizationSafety(
  input: LocalizationAuditInput
): LocalizationAuditResult {
  const sourceLocale = (input.sourceLocale ?? 'en').trim();
  const requiredLocales =
    input.requiredLocales && input.requiredLocales.length > 0
      ? [...new Set(input.requiredLocales.map((l) => l.trim()))]
      : [...DEFAULT_REQUIRED_LOCALES];
  const defaultExpansionCeiling = input.defaultExpansionCeiling ?? 1.35;

  const violations: LocalizationViolation[] = [];
  const sortedEntries = [...input.entries].sort((a, b) => a.key.localeCompare(b.key));

  for (const entry of sortedEntries) {
    const sourceText = entry.translations[sourceLocale];
    if (sourceText === undefined) {
      violations.push({
        key: entry.key,
        locale: sourceLocale,
        code: 'MISSING_KEY',
        severity: 'CRITICAL',
        message: `Missing source locale (${sourceLocale}) string for key "${entry.key}".`
      });
      continue;
    }

    if (sourceText.trim().length === 0) {
      violations.push({
        key: entry.key,
        locale: sourceLocale,
        code: 'EMPTY_VALUE',
        severity: 'CRITICAL',
        message: `Source locale (${sourceLocale}) string is empty for key "${entry.key}".`
      });
      continue;
    }

    const sourcePlaceholders = extractPlaceholders(sourceText);
    const sourceLineBreaks = countLineBreaks(sourceText);
    const sourceVisibleLen = visibleTextLength(sourceText);
    const sourceMarkupError = findUnbalancedMarkup(sourceText);
    if (sourceMarkupError) {
      violations.push({
        key: entry.key,
        locale: sourceLocale,
        code: 'UNBALANCED_MARKUP',
        severity: 'CRITICAL',
        message: `Unbalanced rich-text markup in source (${sourceLocale}): ${sourceMarkupError}`,
        actual: sourceText
      });
    }

    const localesToCheck = [
      ...new Set([...requiredLocales, ...Object.keys(entry.translations)])
    ]
      .filter((loc) => loc !== sourceLocale)
      .sort();

    for (const locale of localesToCheck) {
      const value = entry.translations[locale];
      if (value === undefined) {
        violations.push({
          key: entry.key,
          locale,
          code: 'MISSING_KEY',
          severity: 'CRITICAL',
          message: `Missing required translation for locale "${locale}" on key "${entry.key}".`
        });
        continue;
      }

      if (value.trim().length === 0) {
        violations.push({
          key: entry.key,
          locale,
          code: 'EMPTY_VALUE',
          severity: 'CRITICAL',
          message: `Empty translation value for locale "${locale}" on key "${entry.key}".`
        });
        continue;
      }

      const targetPlaceholders = extractPlaceholders(value);
      if (
        placeholderMultisetKey(sourcePlaceholders) !==
        placeholderMultisetKey(targetPlaceholders)
      ) {
        violations.push({
          key: entry.key,
          locale,
          code: 'PLACEHOLDER_MISMATCH',
          severity: 'CRITICAL',
          message: `Format placeholder mismatch in "${locale}" for "${entry.key}" (runtime crash / printf corruption risk).`,
          expected: placeholderMultisetKey(sourcePlaceholders) || '(none)',
          actual: placeholderMultisetKey(targetPlaceholders) || '(none)'
        });
      }

      const markupError = findUnbalancedMarkup(value);
      if (markupError) {
        violations.push({
          key: entry.key,
          locale,
          code: 'UNBALANCED_MARKUP',
          severity: 'CRITICAL',
          message: `Unbalanced rich-text markup in "${locale}" for "${entry.key}": ${markupError}`,
          actual: value
        });
      }

      const targetLineBreaks = countLineBreaks(value);
      if (targetLineBreaks !== sourceLineBreaks) {
        violations.push({
          key: entry.key,
          locale,
          code: 'NEWLINE_PARITY_MISMATCH',
          severity: 'WARNING',
          message: `Line-break count mismatch in "${locale}" for "${entry.key}" (HUD clipping risk).`,
          expected: String(sourceLineBreaks),
          actual: String(targetLineBreaks)
        });
      }

      const targetVisibleLen = visibleTextLength(value);
      if (entry.maxChars !== undefined && entry.maxChars > 0 && targetVisibleLen > entry.maxChars) {
        violations.push({
          key: entry.key,
          locale,
          code: 'UI_OVERFLOW_HARD_CAP',
          severity: 'CRITICAL',
          message: `Locale "${locale}" string (${targetVisibleLen} chars) exceeds UI hard cap (${entry.maxChars} chars) on "${entry.key}".`,
          expected: `<= ${entry.maxChars} chars`,
          actual: `${targetVisibleLen} chars`
        });
      } else if (sourceVisibleLen >= 8) {
        const ceiling =
          LOCALE_EXPANSION_CEILINGS[locale] ?? defaultExpansionCeiling;
        const maxAllowed = Math.ceil(sourceVisibleLen * ceiling);
        if (targetVisibleLen > maxAllowed) {
          const ratio = Math.round((targetVisibleLen / sourceVisibleLen) * 100) / 100;
          violations.push({
            key: entry.key,
            locale,
            code: 'UI_EXPANSION_CEILING_EXCEEDED',
            severity: 'WARNING',
            message: `Locale "${locale}" expands ${ratio}x vs ${sourceLocale} (ceiling ${ceiling}x = ${maxAllowed} chars) on "${entry.key}".`,
            expected: `<= ${maxAllowed} chars (${ceiling}x)`,
            actual: `${targetVisibleLen} chars (${ratio}x)`
          });
        }
      }
    }
  }

  const criticalCount = violations.filter((v) => v.severity === 'CRITICAL').length;
  const warningCount = violations.filter((v) => v.severity === 'WARNING').length;
  const overallVerdict: GateVerdict =
    criticalCount > 0 ? 'CERT_REJECT_RISK' : warningCount > 0 ? 'CERT_WARN' : 'CERT_PASS';

  const payloadWithoutDigest = {
    issueKey: input.issueKey,
    sourceLocale,
    requiredLocales,
    checkedKeys: sortedEntries.length,
    overallVerdict,
    criticalCount,
    warningCount,
    violations
  };

  return {
    ...payloadWithoutDigest,
    auditDigest: sha256Canonical(payloadWithoutDigest)
  };
}
