import type { OmniVoxResult, QcTrackingEntry } from '../types/omnivox.ts';

/**
 * Formats an OmniVoxResult in the exact Section 02 Format (F) UTF-8 Markdown standard.
 */
export function formatResultAsMarkdown(result: OmniVoxResult): string {
  const lines: string[] = [];
  lines.push(`# OmniVox Output — ${result.sourceLabel}`);
  lines.push('');
  lines.push('### OmniVox Output Summary');
  lines.push(
    `- **Mode:** ${result.mode} | **Detected Language(s):** ${result.detectedLanguages} | **Status:** ${result.status}`
  );
  lines.push(
    `- **Processed (IST):** ${result.createdAtIst} (Asia/Kolkata, UTC+05:30) | **Role:** ${result.userRole}`
  );
  lines.push(
    `- **Bengali Script Safeguard:** ${result.safeguard.encodingStandard} | Devanagari Leaks: ${result.safeguard.devanagariLeakCount} | ANSI Artifacts: ${result.safeguard.legacyAnsiArtifactCount} | Conjuncts (যুক্তাক্ষর): ${result.safeguard.conjunctCount}`
  );
  lines.push('');

  if (result.status === 'Escalated' && result.escalationMessage) {
    lines.push('### Escalation Notice');
    lines.push(`> ${result.escalationMessage}`);
    lines.push('');
  }

  if (result.originalSegments.length > 0) {
    lines.push('### 1. Original Transcript');
    for (const seg of result.originalSegments) {
      lines.push(`\`[${seg.timestamp}] ${seg.speaker}:\` ${seg.text}`);
    }
    lines.push('');
  }

  if (result.englishSegments.length > 0) {
    lines.push('### 2. English Translation');
    for (const seg of result.englishSegments) {
      lines.push(`\`[${seg.timestamp}] ${seg.speaker}:\` ${seg.text}`);
    }
    lines.push('');
  }

  lines.push('### 3. Structured Work Output (Key Notes & Action Items)');
  if (result.coreSummary.length > 0) {
    lines.push('');
    lines.push('#### Core Summary');
    for (const item of result.coreSummary) {
      lines.push(`- ${item}`);
    }
  }

  if (result.keyConcepts.length > 0) {
    lines.push('');
    lines.push('#### Key Concepts / Terms');
    for (const concept of result.keyConcepts) {
      lines.push(`- **${concept.term}:** ${concept.explanation}`);
    }
  }

  if (result.actionItems.length > 0) {
    lines.push('');
    lines.push('#### Action Items');
    for (const action of result.actionItems) {
      lines.push(`- [ ] ${action}`);
    }
  }

  if (result.studyPrompts.length > 0) {
    lines.push('');
    lines.push('#### Self-Check Study Prompts');
    result.studyPrompts.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q}`);
    });
  }

  return lines.join('\n').normalize('NFC');
}

export function formatResultAsPlainText(result: OmniVoxResult): string {
  return formatResultAsMarkdown(result)
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '');
}

/**
 * Triggers a browser download with UTF-8 BOM so Bengali Unicode renders reliably in Windows Notepad, Word, and Excel.
 */
export function downloadUtf8File(
  filename: string,
  content: string,
  mimeType: string = 'text/plain;charset=utf-8'
): void {
  const normalized = '\uFEFF' + content.normalize('NFC');
  const blob = new Blob([normalized], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Exports a Word / Google Docs compatible UTF-8 HTML .doc file with explicit Bengali Unicode shaping fonts.
 */
export function exportResultAsWordDoc(
  result: OmniVoxResult,
  display: 'timestamped' | 'plain' = 'timestamped'
): void {
  const includeTimestamp = display === 'timestamped';
  const renderTranscriptTable = (segments: OmniVoxResult['originalSegments']) => {
    const headers = \`\${includeTimestamp ? '<th>Timestamp</th>' : ''}<th>Speaker</th><th>Transcript</th>\`;
    const timestampPattern = /\[\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*\]\s*/g;

    // Plain mode is a reading view: combine consecutive ASR chunks from the same speaker.
    const displaySegments = includeTimestamp ? segments : segments.reduce<Array<{ speaker: string; text: string }>>((groups, segment) => {
      const speaker = segment.speaker?.trim() || 'Speaker not identified';
      const cleanText = segment.text.replace(timestampPattern, '').replace(/\s+/g, ' ').trim();
      if (!cleanText) return groups;
      const previous = groups[groups.length - 1];
      if (previous && previous.speaker === speaker) previous.text = \`\${previous.text} \${cleanText}\`.trim();
      else groups.push({ speaker, text: cleanText });
      return groups;
    }, []);

    let previousSpeaker: string | null = null;
    const rows = displaySegments.flatMap((segment) => {
      const speakerName = segment.speaker?.trim() || 'Speaker not identified';
      const speakerChanged = previousSpeaker !== speakerName;
      previousSpeaker = speakerName;
      const matches = includeTimestamp ? [...segment.text.matchAll(timestampPattern)] : [];
      const splitRows = includeTimestamp && matches.length
        ? matches.map((match, index) => {
            const rowStart = (match.index ?? 0) + match[0].length;
            const rowEnd = index + 1 < matches.length ? (matches[index + 1].index ?? segment.text.length) : segment.text.length;
            const parts = match[1].split(':');
            const timestamp = parts.length === 2 ? \`\${parts[0].padStart(2, '0')}:\${parts[1].padStart(2, '0')}\` : match[1];
            return { timestamp, text: segment.text.slice(rowStart, rowEnd).trim() };
          }).filter((row) => row.text.length > 0)
        : [{ timestamp: includeTimestamp ? segment.timestamp || '' : '', text: segment.text.trim() }];
      return splitRows.map((row, rowIndex) => {
        const speakerCell = speakerChanged && rowIndex === 0 ? escapeHtml(speakerName) : '';
        return \`<tr>\${includeTimestamp ? \`<td class="timestamp">\${escapeHtml(row.timestamp)}</td>\` : ''}<td class="speaker">\${speakerCell}</td><td class="transcript">\${escapeHtml(row.text)}</td></tr>\`;
      });
    }).join('');
    return \`<table class="transcript-table"><thead><tr>\${headers}</tr></thead><tbody>\${rows || \`<tr><td colspan="\${includeTimestamp ? 3 : 2}">No segments.</td></tr>\`}</tbody></table>\`;
  };

  const summaryList = result.coreSummary.map((b) => `<li>${escapeHtml(b)}</li>`).join('');
  const conceptList = result.keyConcepts.map((c) => `<li><strong>${escapeHtml(c.term)}:</strong> ${escapeHtml(c.explanation)}</li>`).join('');
  const actionList = result.actionItems.map((a) => `<li>${escapeHtml(a)}</li>`).join('');
  const studyList = result.studyPrompts.map((q) => `<li>${escapeHtml(q)}</li>`).join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="bn">
<head>
<meta charset="utf-8" />
<title>OmniVox — ${escapeHtml(result.sourceLabel)}</title>
<style>
  body { font-family: 'Noto Sans Bengali', 'Nirmala UI', 'Kalpurush', 'Segoe UI', sans-serif; color: #0F172A; line-height: 1.65; margin: 24px; }
  h1 { font-size: 20pt; color: #1557C0; margin-bottom: 4px; }
  h2 { font-size: 13pt; color: #0F172A; border-bottom: 1px solid #CBD5E1; padding-bottom: 4px; margin-top: 20px; }
  .meta { font-size: 9.5pt; color: #475569; margin-bottom: 16px; }
  .transcript-table { width: 100%; border-collapse: collapse; table-layout: auto; margin: 8px 0 18px; }
  .transcript-table th, .transcript-table td { border: 1px solid #CBD5E1; padding: 7px 9px; text-align: left; vertical-align: top; }
  .transcript-table th { background: #E7F3F7; color: #0F172A; font-weight: bold; }
  .transcript-table .timestamp { width: 12%; white-space: nowrap; font-family: Consolas, monospace; color: #1557C0; }
  .transcript-table .speaker { width: 20%; }
  .transcript-table .transcript { width: auto; }
  li { margin: 4px 0; }
</style>
</head>
<body>
  <h1>OmniVox — ${escapeHtml(result.sourceLabel)}</h1>
  <div class="meta">Mode: ${escapeHtml(result.mode)} | Detected Language(s): ${escapeHtml(result.detectedLanguages)} | Status: ${escapeHtml(result.status)} | Processed (IST): ${escapeHtml(result.createdAtIst)} | Encoding: ${escapeHtml(result.safeguard.encodingStandard)}</div>
  <h2>1. Original Transcript</h2>
  ${renderTranscriptTable(result.originalSegments)}
  <h2>2. English Translation</h2>
  ${renderTranscriptTable(result.englishSegments)}
  <h2>3. Structured Work Output</h2>
  ${summaryList ? `<h3>Core Summary</h3><ul>${summaryList}</ul>` : ''}
  ${conceptList ? `<h3>Key Concepts / Terms</h3><ul>${conceptList}</ul>` : ''}
  ${actionList ? `<h3>Action Items</h3><ul>${actionList}</ul>` : ''}
  ${studyList ? `<h3>Self-Check Study Prompts</h3><ol>${studyList}</ol>` : ''}
</body>
</html>`;

  const safeSlug = result.sourceLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadUtf8File(`OmniVox_${safeSlug}.doc`, html, 'application/msword;charset=utf-8');
}

export function exportQcSheetAsCsv(rows: QcTrackingEntry[]): void {
  const header = [
    'Timestamp (IST)',
    'User Role',
    'Language Mode',
    'Style',
    'Audio / Input Reference',
    'No Hallucination Verified',
    'Bilingual Unicode Aligned',
    'Timestamps Verified',
    'QC & Delivery Status',
    'Notes',
  ];

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const body = rows.map((r) =>
    [
      r.timestampIst,
      r.userRole,
      r.languageMode,
      r.style,
      r.inputReference,
      r.noHallucinationVerified ? 'Yes' : 'No',
      r.bilingualUnicodeAligned ? 'Yes' : 'No',
      r.timestampsVerified ? 'Yes' : 'No',
      r.status,
      r.notes ?? '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadUtf8File(
    `OmniVox_QC_Tracking_Sheet_${new Date().toISOString().slice(0, 10)}.csv`,
    [header.map(escapeCsv).join(','), ...body].join('\n'),
    'text/csv;charset=utf-8'
  );
}
