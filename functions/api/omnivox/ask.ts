import {
  createOmniVoxAiClient,
  formatGeminiError,
  runAskGuardrail,
} from '../../../src/shared/omnivoxEngine.ts';
import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const body = (await context.request.json()) as {
      question?: string;
      transcriptContext?: string;
      provider?: 'gemini' | 'groq' | 'openai' | 'claude';
      model?: string;
    };
    const apiKey = context.request.headers.get('X-OmniVox-Provider-Key') || '';
    if (!apiKey || !body.provider || !body.model) return jsonResponse({ error: 'Unlock your API key vault and select a connected text provider and model.' }, 401);
    const ai = createOmniVoxAiClient(apiKey, body.provider, body.model);

    if (!body.question || !body.question.trim()) {
      return jsonResponse({ error: 'Please enter a question or test prompt.' }, 400);
    }

    const answer = await runAskGuardrail(ai, {
      question: body.question,
      transcriptContext: body.transcriptContext,
      model: body.model,
    });
    return jsonResponse(answer, 200);
  } catch (err) {
    const formatted = formatGeminiError(err);
    return jsonResponse({ error: formatted.message }, formatted.status);
  }
}
