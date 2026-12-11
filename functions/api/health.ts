import { formatIstTimestamp } from '../../src/server/bengaliSafeguard.ts';
import { jsonResponse, type PagesContext } from '../_shared/cf.ts';

export async function onRequestGet(_context: PagesContext): Promise<Response> {
  return jsonResponse({
    ok: true,
    runtime: 'cloudflare-pages-functions',
    timestampIst: formatIstTimestamp(),
  });
}
