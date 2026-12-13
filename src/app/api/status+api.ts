import { aiAvailable } from '@/server/ai';
import { storageHealth } from '@/server/kv';
import { offersConfigured } from '@/server/offers';

export async function GET(request: Request) {
  const base = { ok: true, ai: aiAvailable(), offers: offersConfigured() };
  // The storage check makes a network call, so it only runs when asked for.
  if (new URL(request.url).searchParams.get('check') !== 'storage') return Response.json(base);
  return Response.json({ ...base, storage: await storageHealth() });
}
