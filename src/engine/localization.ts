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
 * and Unreal/C printf (%s, %d, %.2f, %1$s) while ignoring escaped %% / {{ / }} literals
 * and ordinary percentages (e.g., "+20% damage", "50%off", "100%crit").
 */
export function extractPlaceholders(text: string): string[] {
  const tokens: string[] = [];
  // Strip escaped double-percent (%%) and escaped C#/Unity double braces ({{ / }}) first
  const sanitized = text.replace(/%%/g, '').replace(/\{\{|\}\}/g, '');

  const braceRegex = /\{([a-zA-Z0-9_]+(?::[^}]+)?)\}/g;
  let match: RegExpExecArray | null;
  while ((match = braceRegex.exec(sanitized)) !== null) {
    tokens.push(`{${match[1]}}`);
  }

  // Negative lookbehind `(?<!\d)` skips digit-prefixed percentages ("50%off", "20%up", "100%crit").
  // For brace-prefixed percentages ("{0}%off", "{bonus}%crit"), skip only when `%` immediately
  // follows `}` AND is followed by an ASCII word letter—preserving real printf tokens with unit
  // suffixes ("%dms", "%dpx", "%dMB", "%dx%d") and brace-adjacent tokens ("{0}%s", "{level}%d").
  const printfRegex =
    /(?<!\d)%(?:\d+\$)?[-+#0]*(?:\d+|\*)?(?:\.(?:\d+|\*))?(?:hh|h|ll|l|z|t)?[diuoxXfFeEgGaAcsp]/g;
  while ((match = printfRegex.exec(sanitized)) !== null) {
    const prevChar = match.index > 0 ? sanitized[match.index - 1] : '';
    const nextChar = sanitized[match.index + match[0].length] ?? '';
    if (prevChar === '}' && /[a-zA-Z]/.test(nextChar)) {
      continue;
    }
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

const GAMEPAD_PROMPT_TOKENS = new Set([
  'A',
  'B',
  'X',
  'Y',
  'LT',
  'RT',
  'LB',
  'RB',
  'LS',
  'RS',
  'L1',
  'R1',
  'L2',
  'R2',
  'L3',
  'R3',
  'ZL',
  'ZR',
  'SL',
  'SR',
  'DPAD',
  'D-PAD',
  'START',
  'SELECT',
  'OPTIONS',
  'SHARE',
  'MENU',
  'VIEW'
]);

function isGamepadPromptToken(
  rawTag: string,
  hasAttrs: boolean,
  isClosing: boolean,
  fullText: string
): boolean {
  if (isClosing || hasAttrs) return false;
  if (!GAMEPAD_PROMPT_TOKENS.has(rawTag)) return false;
  // Case-sensitive exact check: `<b>Press <B></b>` has lowercase `</b>`, NOT `</B>`,
  // so uppercase `<B>` stays a gamepad button while explicit `<B>Bold</B>` is validated as markup.
  const closePattern = new RegExp(`<\\/${rawTag.replace(/-/g, '\\-')}\\s*>`);
  return !closePattern.test(fullText);
}

// Matches both Unity TMP `=` attributes (<color=#FF0000>) and standard space-separated HTML/TMP
// attributes (<a href="https://...">, <span class="crit">, <sprite name="coin">, <icon name="x" />).
function createRichTextTagRegex(): RegExp {
  return /<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)((?:=|\s+)(?:[^>"']|"[^"]*"|'[^']*')*?)?\s*(\/?)>/g;
}

/**
 * Verifies balanced rich-text tags common in Unity TextMeshPro / Unreal RichTextBlock / HTML
 * (e.g., <color=#FF0000>...</color>, <a href="...">...</a>, <b>...</b>) while permitting inline
 * self-contained controller prompt glyphs like <A> or <LT> and self-closing <sprite name="...">.
 */
export function findUnbalancedMarkup(text: string): string | null {
  const stack: string[] = [];
  const tagRegex = createRichTextTagRegex();
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(text)) !== null) {
    const isClosing = match[1] === '/';
    const rawTagName = match[2] ?? '';
    const tagName = rawTagName.toLowerCase();
    const hasAttrs = Boolean(match[3]);
    const isSelfClosing =
      match[4] === '/' ||
      tagName === 'br' ||
      tagName === 'sprite' ||
      isGamepadPromptToken(rawTagName, hasAttrs, isClosing, text);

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
  // Strip rich-text markup tags (including space-attributed <a href="..."> and <sprite name="...">)
  // while counting inline controller prompt glyphs (e.g., <A>, <LT>) as 1 visible icon char.
  const withoutMarkup = text.replace(
    createRichTextTagRegex(),
    (_full, slash: string, rawTagName: string, attrs: string | undefined) => {
      if (isGamepadPromptToken(rawTagName, Boolean(attrs), slash === '/', text)) {
        return '■';
      }
      return '';
    }
  );
  return withoutMarkup.trim().length;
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
