import {
  createOmniVoxAiClient,
  formatGeminiError,
  runSyncEdit,
} from '../../../src/shared/omnivoxEngine.ts';
import type { LanguageMode, TranscriptSegment } from '../../../src/types/omnivox.ts';
import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const body = (await context.request.json()) as {
      originalSegments: TranscriptSegment[];
      englishSegments: TranscriptSegment[];
      editedIndex: number;
      languageMode: LanguageMode;
      provider?: 'gemini' | 'groq' | 'openai' | 'claude';
      model?: string;
    };
    const apiKey = context.request.headers.get('X-OmniVox-Provider-Key') || '';
    if (!apiKey || !body.provider || !body.model) return jsonResponse({ error: 'Unlock your API key vault and select a connected text provider and model.' }, 401);
    const ai = createOmniVoxAiClient(apiKey, body.provider, body.model);

    if (
      !Array.isArray(body.originalSegments) ||
      body.editedIndex < 0 ||
      body.editedIndex >= body.originalSegments.length
    ) {
      return jsonResponse({ error: 'Invalid segment edit payload.' }, 400);
    }

    const synced = await runSyncEdit(ai, { ...body, model: body.model });
    return jsonResponse(synced, 200);
  } catch (err) {
    const formatted = formatGeminiError(err);
    return jsonResponse({ error: formatted.message }, formatted.status);
  }
}
