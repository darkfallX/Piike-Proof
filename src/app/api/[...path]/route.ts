import { demo, bus, read } from "@/lib/store";
import { codePattern } from "@/lib/model";
import { ensure, HttpError } from "@/lib/state-machine";
import { listBanks } from "@/lib/rails/paystack";
import { pricing, resolve, send, sample, watch } from "@/lib/payments";
import { dispatch, receiveWebhook } from "@/lib/webhook";
import { acquireStream, checkRateLimit, clientIp } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
function stream(c: string, req: Request, ip: string) {
  const signal = req.signal;
  const release = acquireStream(ip);
  let dispose = () => {};
  const lastEventId = Number(req.headers.get("last-event-id") || 0);
  const body = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      let version = 0;
      let closed = false;
      let ticks = 0;
      const write = (s: string) => {
        if (closed) return;
        controller.enqueue(enc.encode(s));
      };
      const update = (force = false) => {
        if (closed) return;
        try {
          const r = read(c);
          if (!force && version === r.payload.version) return;
          version = r.payload.version;
          write(
            "event: receipt_updated\nid: " +
              version +
              "\ndata: " +
              JSON.stringify(r) +
              "\n\n",
          );
        } catch {
          dispose();
        }
      };
      const onBus = () => update(false);
      bus.on(c, onBus);
      const isDev = process.env.NODE_ENV !== "production";
      const intervalMs = isDev ? 1000 : 12000;
      const timer = setInterval(() => {
        if (closed) return;
        ticks += 1;
        update(false);
        if (!isDev || ticks % 12 === 0) {
          try {
            write(": ping\n\n");
          } catch {
            dispose();
          }
        }
      }, intervalMs);
      dispose = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        bus.off(c, onBus);
        signal.removeEventListener("abort", dispose);
        release();
      };
      signal.addEventListener("abort", dispose, { once: true });
      if (Number.isSafeInteger(lastEventId) && lastEventId > 0) {
        version = lastEventId;
      }
      update(true);
    },
    cancel() {
      dispose();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
function requestOrigin(req: Request) {
  const url = new URL(req.url);
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
    url.protocol.replace(":", "");
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
    req.headers.get("host")?.trim() ||
    url.host;
  return `${proto}://${host}`;
}
function isSameOrigin(origin: string | null, expectedOrigin: string) {
  if (!origin) return true;
  if (origin === expectedOrigin) return true;
  try {
    return new URL(origin).host === new URL(expectedOrigin).host;
  } catch {
    return false;
  }
}
async function handler(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const parts = (await params).path,
      path = parts.join("/"),
      ip = clientIp(req);
    if (req.method === "GET") {
      if (path === "banks") {
        checkRateLimit(`banks:${ip}`, 60, 60_000);
        return json({ banks: await listBanks(), ...pricing() });
      }
      if (parts[0] === "receipts" && codePattern.test(parts[1])) {
        checkRateLimit(`receipt:${ip}`, 180, 60_000);
        const c = parts[1];
        sample(c);
        const r = read(c);
        if (["INITIATED", "CRYPTO_CONFIRMED"].includes(r.payload.status))
          void watch(c);
        if (parts.length === 2) return json(r);
        if (parts[2] === "stream") return stream(c, req, ip);
        if (parts[2] === "audit")
          return json({ events: r.events, signingKeyId: r.signingKeyId });
      }
    } else {
      const raw = await req.text();
      ensure(raw.length < 65536);
      if (path === "webhooks/paystack") {
        checkRateLimit(`webhook:${ip}`, 60, 60_000);
        return json(
          await receiveWebhook(
            raw,
            req.headers.get("x-paystack-signature") || "",
          ),
        );
      }
      ensure(req.headers.get("content-type")?.includes("application/json"));
      const origin = req.headers.get("origin");
      const expectedOrigin = requestOrigin(req);
      ensure(
        req.headers.get("sec-fetch-site") !== "cross-site" &&
          isSameOrigin(origin, expectedOrigin),
        "Request rejected",
        "FORBIDDEN",
        403,
      );
      const b = JSON.parse(raw);
      ensure(b && typeof b === "object");
      if (path === "payouts/resolve-account") {
        checkRateLimit(`resolve:${ip}`, 60, 60_000);
        return json(await resolve(b));
      }
      if (path === "payouts") {
        checkRateLimit(`payouts:${ip}`, 30, 60_000);
        const r = await send(b, expectedOrigin);
        return json(r.body, r.status);
      }
      if (path === "demo/dispatch-webhook" && demo) {
        checkRateLimit(`dispatch:${ip}`, 60, 60_000);
        return json(dispatch(b.proofCode, b.outcome));
      }
    }
    return json({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
  } catch (e) {
    if (e instanceof HttpError)
      return json({ error: { code: e.code, message: e.message } }, e.status);
    if (e instanceof SyntaxError)
      return json(
        { error: { code: "INVALID_REQUEST", message: "Invalid JSON" } },
        400,
      );
    console.error("Request failed", e instanceof Error ? e.name : "unknown");
    return json(
      {
        error: {
          code: "RAIL_UNAVAILABLE",
          message: "Service unavailable. Please retry.",
        },
      },
      502,
    );
  }
}
export { handler as GET, handler as POST };
