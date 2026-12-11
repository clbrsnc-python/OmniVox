import {
  createOmniVoxAiClient,
  formatGeminiError,
  runAskGuardrail,
} from '../../../src/shared/omnivoxEngine.ts';
import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const ai = createOmniVoxAiClient(context.env.GEMINI_API_KEY);
    const body = (await context.request.json()) as {
      question?: string;
      transcriptContext?: string;
    };

    if (!body.question || !body.question.trim()) {
      return jsonResponse({ error: 'Please enter a question or test prompt.' }, 400);
    }

    const answer = await runAskGuardrail(ai, {
      question: body.question,
      transcriptContext: body.transcriptContext,
    });
    return jsonResponse(answer, 200);
  } catch (err) {
    const formatted = formatGeminiError(err);
    return jsonResponse({ error: formatted.message }, formatted.status);
  }
}
