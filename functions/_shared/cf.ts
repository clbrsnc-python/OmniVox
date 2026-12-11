export interface CfEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
}

export interface PagesContext {
  request: Request;
  env: CfEnv;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Converts an ArrayBuffer to base64 using chunked Web APIs (safe for Cloudflare Workers without Node Buffer).
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000; // 32 KB chunks avoid call-stack overflow
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
