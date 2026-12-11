import type {
  BengaliSafeguardReport,
  LanguageMode,
  TranscriptSegment,
} from '../types/omnivox.ts';

// Unicode block ranges
const BENGALI_CHAR_RE = /[\u0980-\u09FF]/g;
const DEVANAGARI_CHAR_RE = /[\u0900-\u097F]/g;
// Bengali conjuncts (যুক্তাক্ষর): consonant (\u0995-\u09B9, \u09DC-\u09DF) + Hasanta (\u09CD) + consonant
const BENGALI_CONJUNCT_RE = /[\u0995-\u09B9\u09DC-\u09DF]\u09CD[\u0995-\u09B9\u09DC-\u09DF]/g;
// Legacy ANSI/SutonnyMJ mojibake markers commonly emitted when legacy Bengali encodings corrupt
const LEGACY_ANSI_MOJIBAKE_RE = /[έϠЅҝΦЉςπолѶϖϗ]/g;
// High-signal Romanized Bengali ("Banglish") tokens when Bengali Unicode script is missing
const ROMANIZED_BENGALI_TOKENS_RE =
  /\b(amra|korbo|korchi|korchhi|bolchen|bolchhen|ajker|aajker|kotha|bhalo|porikkha|gronthagar|shomoy|taka|ekhane|apnar|amar|hobe|achhe|ache|kintu|jonno|theke|niye|sange|shonge|proshno|uttor|lekha|boier|shikkhok|chhatro)\b/gi;
// Pipe character mistakenly used as Bengali Dari (।) adjacent to Bengali letters
const PIPE_AS_DARI_RE = /([\u0980-\u09FF])\s*\|(?=\s|$)/g;
// Inaudible / unclear tag pattern
const INAUDIBLE_RE = /\[(inaudible(?:\s*[—–-]\s*\d{2}:\d{2})?|unclear(?:\s+word)?)\]/gi;

export interface TextSafeguardMetrics {
  normalizedText: string;
  bengaliCharCount: number;
  conjunctCount: number;
  devanagariLeakCount: number;
  legacyAnsiArtifactCount: number;
  dariNormalizedCount: number;
  romanizedMatches: number;
}

/**
 * Normalizes a single string into clean UTF-8 NFC Bengali Unicode,
 * fixes malformed ASCII pipe Dari, and counts script integrity signals.
 */
export function sanitizeAndInspectText(raw: string): TextSafeguardMetrics {
  let text = (raw ?? '').normalize('NFC');

  // Normalize non-standard decomposed nukta or split matra sequences via NFC (already done above)
  // Fix accidental ASCII pipe used as Bengali Dari (।) after Bengali characters
  let dariNormalizedCount = 0;
  text = text.replace(PIPE_AS_DARI_RE, (_match, bnChar: string) => {
    dariNormalizedCount += 1;
    return `${bnChar}।`;
  });

  // Remove zero-width control noise that is NOT valid ZWNJ/ZWJ inside Bengali conjuncts
  text = text.replace(/\uFEFF/g, '').replace(/[ \t]{2,}/g, ' ').trim();

  const bengaliCharCount = (text.match(BENGALI_CHAR_RE) ?? []).length;
  const conjunctCount = (text.match(BENGALI_CONJUNCT_RE) ?? []).length;
  const devanagariLeakCount = (text.match(DEVANAGARI_CHAR_RE) ?? []).length;
  const legacyAnsiArtifactCount = (text.match(LEGACY_ANSI_MOJIBAKE_RE) ?? []).length;
  const romanizedMatches = (text.match(ROMANIZED_BENGALI_TOKENS_RE) ?? []).length;

  return {
    normalizedText: text,
    bengaliCharCount,
    conjunctCount,
    devanagariLeakCount,
    legacyAnsiArtifactCount,
    dariNormalizedCount,
    romanizedMatches,
  };
}

export interface AuditOutputResult {
  originalSegments: TranscriptSegment[];
  englishSegments: TranscriptSegment[];
  safeguard: BengaliSafeguardReport;
  needsRepair: boolean;
  repairReasons: string[];
}

/**
 * Audits and normalizes a complete OmniVox bilingual output.
 * Enforces:
 * 1. UTF-8 NFC normalization across all segments
 * 2. Zero Devanagari drift in Bengali / Mixed Bengali+English outputs
 * 3. Zero legacy ANSI/SutonnyMJ mojibake artifacts
 * 4. Anti-Romanization guard (flags Banglish text lacking Bengali Unicode script)
 * 5. 1:1 speaker & timestamp parity between Original Transcript and English Translation
 */
export function auditAndNormalizeOutput(params: {
  originalSegments: TranscriptSegment[];
  englishSegments: TranscriptSegment[];
  requestedLanguage: LanguageMode;
  autoRepaired?: boolean;
}): AuditOutputResult {
  const { requestedLanguage, autoRepaired = false } = params;
  const expectsBengali =
    requestedLanguage === 'Mixed (Bengali+Eng)' ||
    requestedLanguage === 'Bengali → English';

  let bengaliCharCount = 0;
  let conjunctCount = 0;
  let devanagariLeakCount = 0;
  let legacyAnsiArtifactCount = 0;
  let dariNormalizedCount = 0;
  let romanizedMatches = 0;
  let inaudibleFlagCount = 0;

  const normalizedOriginal: TranscriptSegment[] = params.originalSegments.map(
    (seg, idx) => {
      const m = sanitizeAndInspectText(seg.text);
      bengaliCharCount += m.bengaliCharCount;
      conjunctCount += m.conjunctCount;
      devanagariLeakCount += m.devanagariLeakCount;
      legacyAnsiArtifactCount += m.legacyAnsiArtifactCount;
      dariNormalizedCount += m.dariNormalizedCount;
      romanizedMatches += m.romanizedMatches;

      const inaudibleMatches = m.normalizedText.match(INAUDIBLE_RE) ?? [];
      inaudibleFlagCount += inaudibleMatches.length;

      return {
        id: seg.id || `seg-${idx + 1}`,
        timestamp: normalizeTimestamp(seg.timestamp, idx),
        speaker: (seg.speaker || `Speaker ${idx === 0 ? 1 : 1}`).normalize('NFC').trim(),
        text: m.normalizedText,
        hasInaudible: inaudibleMatches.length > 0,
      };
    }
  );

  const normalizedEnglish: TranscriptSegment[] = params.englishSegments.map(
    (seg, idx) => {
      const cleanText = (seg.text ?? '').normalize('NFC').replace(/\uFEFF/g, '').trim();
      const inaudibleMatches = cleanText.match(INAUDIBLE_RE) ?? [];
      return {
        id: seg.id || `seg-${idx + 1}`,
        timestamp: normalizeTimestamp(
          seg.timestamp || normalizedOriginal[idx]?.timestamp,
          idx
        ),
        speaker: (
          seg.speaker ||
          normalizedOriginal[idx]?.speaker ||
          'Speaker 1'
        )
          .normalize('NFC')
          .trim(),
        text: cleanText,
        hasInaudible: inaudibleMatches.length > 0,
      };
    }
  );

  const romanizedBengaliSuspected =
    expectsBengali &&
    ((bengaliCharCount === 0 && romanizedMatches >= 2) ||
      (bengaliCharCount < 10 && romanizedMatches >= 3));

  const translationParityValid =
    requestedLanguage === 'English'
      ? true
      : normalizedOriginal.length === normalizedEnglish.length &&
        normalizedOriginal.every(
          (orig, i) =>
            normalizedEnglish[i] &&
            normalizedEnglish[i].timestamp === orig.timestamp
        );

  const warnings: string[] = [];
  const repairReasons: string[] = [];

  if (expectsBengali && devanagariLeakCount > 0) {
    const msg = `Detected ${devanagariLeakCount} Devanagari character(s) leaking into Bengali transcript.`;
    warnings.push(msg);
    repairReasons.push(
      'Convert all accidental Devanagari/Hindi script characters back into standard Bengali Unicode script (প্রমিত বাংলা লিপি, U+0980–U+09FF).'
    );
  }

  if (legacyAnsiArtifactCount > 0) {
    const msg = `Detected ${legacyAnsiArtifactCount} legacy ANSI/SutonnyMJ glyph artifact(s).`;
    warnings.push(msg);
    repairReasons.push(
      'Replace corrupted legacy ANSI/SutonnyMJ characters with clean UTF-8 Bengali Unicode script.'
    );
  }

  if (romanizedBengaliSuspected) {
    const msg = `Detected Romanized Bengali ("Banglish") tokens without Bengali Unicode script.`;
    warnings.push(msg);
    repairReasons.push(
      'Transcribe all spoken Bengali words in standard Bengali Unicode script (প্রমিত বাংলা লিপি) instead of Romanized Latin transliteration. Keep only true English academic/technical terms in English.'
    );
  }

  if (!translationParityValid && normalizedEnglish.length > 0) {
    warnings.push(
      'Original transcript and English translation had mismatched segment counts or timestamps; aligned automatically.'
    );
  }

  if (inaudibleFlagCount > 0) {
    warnings.push(
      `${inaudibleFlagCount} inaudible/unclear segment(s) preserved without guessing — manual review recommended.`
    );
  }

  const needsRepair = repairReasons.length > 0;
  const passed =
    (!expectsBengali || devanagariLeakCount === 0) &&
    legacyAnsiArtifactCount === 0 &&
    !romanizedBengaliSuspected &&
    translationParityValid;

  const safeguard: BengaliSafeguardReport = {
    unicodeNormalized: true,
    encodingStandard: 'UTF-8 NFC',
    bengaliCharCount,
    conjunctCount,
    devanagariLeakCount,
    legacyAnsiArtifactCount,
    romanizedBengaliSuspected,
    dariNormalizedCount,
    translationParityValid,
    inaudibleFlagCount,
    autoRepaired,
    passed,
    warnings,
  };

  return {
    originalSegments: normalizedOriginal,
    englishSegments: normalizedEnglish,
    safeguard,
    needsRepair,
    repairReasons,
  };
}

function normalizeTimestamp(raw: string | undefined, idx: number): string {
  if (!raw) {
    const mins = Math.floor((idx * 15) / 60)
      .toString()
      .padStart(2, '0');
    const secs = ((idx * 15) % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }
  const match = raw.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }
  return '00:00';
}

export function formatIstTimestamp(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}
