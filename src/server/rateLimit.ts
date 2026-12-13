/**
 * Per-visitor request limits for the server routes, which have no login. Counts are kept in
 * memory, so they reset on restart and are per server instance: enough to stop one client from
 * running up a bill, not a substitute for the host's own protection on a large deployment.
 */
const hits = new Map<string, number[]>();

export function clientId(request: Request): string {
  // Cloudflare (which EAS Hosting runs on) reports the caller here; it cannot be set by the caller.
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

/** Returns a 429 response when this client has made more than `max` calls to `name` within `windowMs`. */
export function tooMany(request: Request, name: string, max: number, windowMs = 60_000, now = Date.now()): Response | null {
  const key = `${name}:${clientId(request)}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    const retry = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return Response.json({ ok: false, error: 'rate_limited', reason: 'busy' }, { status: 429, headers: { 'retry-after': String(retry) } });
  }
  recent.push(now);
  hits.set(key, recent);
  // Keep the table from growing without bound on a long-running server.
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  return null;
}

/**
 * The same limit, counted in the shared store when one is configured. On an edge host the
 * in-memory table is per instance and short-lived, so anything that costs money (the AI routes)
 * is counted here instead. Fixed window; falls back to the in-memory limit when there is no
 * shared store or it cannot be reached.
 */
export async function tooManyShared(request: Request, name: string, max: number, windowMs = 60_000): Promise<Response | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return tooMany(request, name, max, windowMs);
  const seconds = Math.ceil(windowMs / 1000);
  const key = `rl:${name}:${clientId(request)}:${Math.floor(Date.now() / windowMs)}`;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(seconds)],
      ]),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) throw new Error(`storage ${res.status}`);
    const count = Number(((await res.json()) as { result?: unknown }[])[0]?.result);
    if (count > max) {
      return Response.json({ ok: false, error: 'rate_limited', reason: 'busy' }, { status: 429, headers: { 'retry-after': String(seconds) } });
    }
    return null;
  } catch {
    return tooMany(request, name, max, windowMs);
  }
}

/** Test hook. */
export function resetRateLimits(): void {
  hits.clear();
}
