import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

type Provider = 'gemini' | 'groq' | 'openai' | 'claude';
type Task = 'text' | 'audio';
const PROVIDERS: Record<Provider, { url: string; headers: (key: string) => Record<string, string> }> = {
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/models', headers: (key) => ({ 'x-goog-api-key': key }) },
  groq: { url: 'https://api.groq.com/openai/v1/models', headers: (key) => ({ Authorization: `Bearer ${key}` }) },
  openai: { url: 'https://api.openai.com/v1/models', headers: (key) => ({ Authorization: `Bearer ${key}` }) },
  claude: { url: 'https://api.anthropic.com/v1/models', headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }) },
};

const PREFERRED: Record<Provider, { text: string[]; audio: string[] }> = {
  gemini: { text: ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'], audio: ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'] },
  groq: { text: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'], audio: ['whisper-large-v3', 'whisper-large-v3-turbo'] },
  openai: { text: ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4.1'], audio: ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1'] },
  claude: { text: ['claude-sonnet-4-5', 'claude-3-7-sonnet-latest'], audio: [] },
};

function supportsTask(provider: Provider, task: Task, model: any, languageMode?: string): boolean {
  const id = String(model.id || model.name || '').replace(/^models\//, '');
  const lower = id.toLowerCase();
  if (provider === 'gemini') {
    const methods: string[] = model.supportedGenerationMethods || [];
    if (!methods.includes('generateContent')) return false;
    if (task === 'audio') return /^gemini-(2|3)\..*(flash|pro)/i.test(id);
    return !/(embedding|aqa|tts|image|robotics)/i.test(id);
  }
  if (provider === 'groq') {
    // Groq's model catalogue also contains speech-generation and other
    // non-chat models (for example Orpheus). A model being listed does not
    // mean it can serve OmniVox's text-structuring chat-completions task.
    if (task === 'audio') {
      if (!/^(whisper-large-v3|whisper-large-v3-turbo)$/.test(lower)) return false;
      // Bengali, Hindi and mixed-language recordings use the full multilingual
      // model only. Never expose English-only Distil Whisper for these modes.
      if (languageMode && languageMode !== 'English') return lower === 'whisper-large-v3';
      return true;
    }
    const chatModel =
      /^(llama-|mixtral-|gemma2-|deepseek-)/i.test(lower) ||
      lower.startsWith('meta-llama/') ||
      lower.startsWith('qwen/') ||
      (lower.startsWith('moonshotai/') && lower.includes('instruct'));
    const nonChatModel = /(whisper|guard|embed|speech|tts|audio|transcribe|orpheus|canopylabs|playai|parler|voice|asr)/i.test(lower);
    return chatModel && !nonChatModel;
  }
  if (provider === 'openai') {
    if (task === 'audio') return /^(whisper-1|gpt-4o(-mini)?-transcribe)$/.test(lower);
    return /^(gpt-|o[1-9])/.test(lower) && !/(transcribe|audio|realtime|tts|embedding)/i.test(lower);
  }
  return task === 'text' && !/(embedding|moderation)/i.test(lower);
}

function modelId(provider: Provider, model: any): string {
  return String(provider === 'gemini' ? model.name || '' : model.id || '').replace(/^models\//, '');
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: { provider?: Provider; apiKey?: string; task?: Task; languageMode?: string; mediaType?: 'audio' | 'video' };
  try { body = await context.request.json() as typeof body; }
  catch { return jsonResponse({ ok: false, error: 'Invalid model-selection request.' }, 400); }

  const provider = body.provider;
  const task = body.task;
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!provider || !(provider in PROVIDERS) || (task !== 'text' && task !== 'audio') || !apiKey || apiKey.length > 512) {
    return jsonResponse({ ok: false, error: 'A connected provider, task, and valid API key are required.' }, 400);
  }
  if (task === 'audio' && provider === 'claude') return jsonResponse({ ok: false, error: 'Claude does not provide OmniVox audio transcription.' }, 400);
  if (task === 'audio' && body.mediaType === 'video' && provider !== 'gemini') {
    return jsonResponse({ ok: false, error: 'Direct MP4 video transcription requires Gemini video-capable models. Groq and OpenAI Whisper accept audio files, not video containers. Choose Gemini or provide an audio-only file.' }, 400);
  }

  try {
    const response = await fetch(PROVIDERS[provider].url, { headers: PROVIDERS[provider].headers(apiKey), cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) return jsonResponse({ ok: false, error: 'The provider rejected this API key. Reconnect the provider and try again.' }, 400);
      return jsonResponse({ ok: false, error: 'Could not retrieve models from the provider. Please try again.' }, 502);
    }
    const payload = await response.json() as { models?: any[]; data?: any[] };
    const available = (provider === 'gemini' ? payload.models || [] : payload.data || [])
      .filter((model) => supportsTask(provider, task, model, body.languageMode))
      .map((model) => modelId(provider, model))
      .filter(Boolean);
    const preferred = PREFERRED[provider][task];
    const selected = preferred.find((id) => available.includes(id)) || available[0];
    if (!selected) return jsonResponse({ ok: false, error: task === 'audio'
      ? 'No compatible audio transcription model is available for this API key. Choose another connected audio provider.'
      : 'No compatible text model is available for this API key.' }, 422);
    return jsonResponse({ ok: true, model: selected, availableCount: available.length });
  } catch {
    return jsonResponse({ ok: false, error: 'Could not reach the provider model list. Check your connection and try again.' }, 502);
  }
}
