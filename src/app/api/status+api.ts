import { aiAvailable } from '@/server/ai';
import { storageHealth } from '@/server/kv';
import { offersConfigured } from '@/server/offers';
import { clientId, tooManyShared } from '@/server/rateLimit';

export async function GET(request: Request) {
  const base = { ok: true, ai: aiAvailable(), offers: offersConfigured() };
  // The storage check makes a network call, so it only runs when asked for.
  if (new URL(request.url).searchParams.get('check') !== 'storage') return Response.json(base);
  // Diagnostics for the request limits: a short fingerprint of how the server tells callers apart
  // (never the address itself), and whether a limit of 3 a minute actually stops a 4th call.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clientId(request)));
  const caller = [...new Uint8Array(digest)].slice(0, 3).map((b) => b.toString(16).padStart(2, '0')).join('');
  const limited = !!(await tooManyShared(request, 'status-check', 3));
  return Response.json({ ...base, storage: await storageHealth(), caller, limited });
}
