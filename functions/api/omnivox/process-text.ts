import {
  createOmniVoxAiClient,
  formatGeminiError,
  runStructuredOmniVoxPipeline,
} from '../../../src/shared/omnivoxEngine.ts';
import type { LanguageMode, TranscriptMode, UserRole } from '../../../src/types/omnivox.ts';
import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const ai = createOmniVoxAiClient(context.env.GEMINI_API_KEY);
    const body = (await context.request.json()) as {
      text?: string;
      mode?: TranscriptMode;
      languageMode?: LanguageMode;
      userRole?: UserRole;
      sourceLabel?: string;
    };

    if (!body.text || !body.text.trim()) {
      return jsonResponse({ error: 'Please provide raw speech text or a transcript.' }, 400);
    }

    const result = await runStructuredOmniVoxPipeline(ai, {
      sourceTranscript: body.text.trim().normalize('NFC'),
      mode: body.mode === 'Verbatim' ? 'Verbatim' : 'Clean',
      languageMode: body.languageMode || 'Mixed (Bengali+Eng)',
      userRole: body.userRole || 'Faculty',
      sourceLabel: body.sourceLabel || 'Raw_Transcript_Input.txt',
      sourceType: 'text',
    });

    return jsonResponse(result, 200);
  } catch (err) {
    const formatted = formatGeminiError(err);
    return jsonResponse({ error: formatted.message }, formatted.status);
  }
}
