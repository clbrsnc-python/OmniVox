import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

type Provider = 'gemini' | 'groq' | 'openai' | 'claude';

const PROVIDER_CHECKS: Record<Provider, { url: string; headers: (key: string) => Record<string, string> }> = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    headers: (key) => ({ 'x-goog-api-key': key }),
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/models',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  openai: {
    url: 'https://api.openai.com/v1/models',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  claude: {
    url: 'https://api.anthropic.com/v1/models',
    headers: (key) => ({
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }),
  },
};

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: { provider?: Provider; apiKey?: string };

  try {
    body = await context.request.json() as { provider?: Provider; apiKey?: string };
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid verification request.' }, 400);
  }

  const provider = body.provider;
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (!provider || !(provider in PROVIDER_CHECKS) || !apiKey || apiKey.length > 512) {
    return jsonResponse({ ok: false, error: 'Choose a supported provider and enter a valid API key.' }, 400);
  }

  const check = PROVIDER_CHECKS[provider];

  try {
    const response = await fetch(check.url, {
      method: 'GET',
      headers: check.headers(apiKey),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });

    if (response.ok) {
      // Do not return provider response data, headers, or the submitted key.
      await response.body?.cancel();
      return jsonResponse({ ok: true, message: 'API key verified.' });
    }

    await response.body?.cancel();

    if (response.status === 401 || response.status === 403) {
      return jsonResponse({ ok: false, error: 'The provider rejected this key. Check that it was copied correctly and is active.' }, 400);
    }

    if (response.status === 429) {
      return jsonResponse({ ok: false, error: 'The provider is rate-limiting verification. Please wait and try again.' }, 429);
    }

    return jsonResponse({ ok: false, error: 'The provider could not verify this key right now. Check provider access and try again.' }, 502);
  } catch {
    return jsonResponse({ ok: false, error: 'Could not reach the provider. Check your connection and try again.' }, 502);
  }
}
