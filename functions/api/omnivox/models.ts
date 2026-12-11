import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

type Provider = 'gemini' | 'groq' | 'openai' | 'claude';
type ProviderModel = { id: string; displayName?: string };

const PROVIDER_ENDPOINTS: Record<Provider, { url: string; headers: (key: string) => Record<string, string> }> = {
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', headers: (key) => ({ 'x-goog-api-key': key }) },
  groq: { url: 'https://api.groq.com/openai/v1/models', headers: (key) => ({ Authorization: 'Bearer ' + key }) },
  openai: { url: 'https://api.openai.com/v1/models', headers: (key) => ({ Authorization: 'Bearer ' + key }) },
  claude: { url: 'https://api.anthropic.com/v1/models?limit=100', headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }) },
};

function getModelId(item: any, provider: Provider): string {
  const raw = typeof item?.id === 'string' ? item.id : typeof item?.name === 'string' ? item.name : '';
  return provider === 'gemini' ? raw.replace(/^models\//, '') : raw;
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: { provider?: Provider; apiKey?: string };
  try { body = await context.request.json() as { provider?: Provider; apiKey?: string }; }
  catch { return jsonResponse({ error: 'Invalid model-list request.' }, 400); }

  const provider = body.provider;
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!provider || !(provider in PROVIDER_ENDPOINTS) || !apiKey || apiKey.length > 512) {
    return jsonResponse({ error: 'Choose a provider and enter its API key.' }, 400);
  }

  try {
    const response = await fetch(PROVIDER_ENDPOINTS[provider].url, {
      method: 'GET', headers: PROVIDER_ENDPOINTS[provider].headers(apiKey),
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const status = response.status;
      await response.body?.cancel().catch(() => undefined);
      const message = status === 401 || status === 403
        ? 'The provider rejected this API key or does not allow model listing.'
        : status === 429 ? 'The provider is rate-limiting model discovery. Try again shortly.'
        : 'Could not retrieve models from this provider. You can still enter a model ID manually.';
      return jsonResponse({ error: message }, status === 429 ? 429 : 400);
    }
    const payload: any = await response.json();
    const items: any[] = provider === 'gemini' ? (payload.models || []) : (payload.data || []);
    const models: ProviderModel[] = items.map((item) => ({
      id: getModelId(item, provider),
      displayName: typeof item?.displayName === 'string' ? item.displayName : undefined,
    })).filter((item) => !!item.id);

    const textModels = models.filter((item) => {
      const id = item.id.toLowerCase();
      if (provider === 'gemini') return (items.find((x) => getModelId(x, provider) === item.id)?.supportedGenerationMethods || []).includes('generateContent');
      if (provider === 'claude') return id.includes('claude');
      return !/(whisper|transcrib|tts|speech|embedding|moderation|dall-e|realtime|guard)/.test(id);
    }).map((item) => item.id).sort();

    const audioModels = provider === 'gemini'
      ? models.filter((item) => (items.find((x) => getModelId(x, provider) === item.id)?.supportedGenerationMethods || []).includes('generateContent')).map((item) => item.id).sort()
      : provider === 'groq' || provider === 'openai'
        ? models.filter((item) => /(whisper|transcrib)/i.test(item.id)).map((item) => item.id).sort()
        : [];

    return jsonResponse({ ok: true, provider, textModels, audioModels, total: models.length }, 200);
  } catch {
    return jsonResponse({ error: 'Could not reach the provider to discover models. You can still enter a model ID manually.' }, 502);
  }
}
