import { HttpError } from "./state-machine";

type Bucket = { count: number; resetAt: number };

const g = globalThis as typeof globalThis & {
  piikeLimits?: Map<string, Bucket>;
  piikeStreams?: Map<string, number>;
};

const limits = (g.piikeLimits ??= new Map<string, Bucket>());
const streams = (g.piikeStreams ??= new Map<string, number>());

export function clientIp(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "local";
  return req.headers.get("x-real-ip")?.trim() || "local";
}

export function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (limits.size > 2000) {
    for (const [k, b] of limits) {
      if (b.resetAt <= now) limits.delete(k);
    }
  }
  const current = limits.get(key);
  if (!current || current.resetAt <= now) {
    limits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (current.count >= limit) {
    throw new HttpError(429, "RATE_LIMITED", "Too many requests. Please wait.");
  }
  current.count += 1;
}

export function acquireStream(ip: string, max = 16) {
  const count = streams.get(ip) || 0;
  if (count >= max) {
    throw new HttpError(
      429,
      "RATE_LIMITED",
      "Too many live connections. Close another tab and retry.",
    );
  }
  streams.set(ip, count + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = (streams.get(ip) || 1) - 1;
    if (next <= 0) streams.delete(ip);
    else streams.set(ip, next);
  };
}
