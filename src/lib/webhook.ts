import { createHmac, timingSafeEqual, randomInt } from "node:crypto";
import { secret, fetchTransferSessionId } from "./rails/paystack";
import { type Outcome, type Stage } from "./model";
import { transitions, ensure } from "./state-machine";
import {
  advance,
  atomic,
  bus,
  hash,
  now,
  one,
  run,
  sql,
  demo,
  read,
  SAMPLE_CODES,
} from "./store";
const outcomes: Record<Outcome, Stage> = {
  "transfer.failed": "FAILED",
  "transfer.success": "SETTLED",
  "transfer.reversed": "REVERSED",
};
export function mac(raw: string) {
  return createHmac("sha512", secret()).update(raw).digest("hex");
}
export function receive(raw: string, signature: string, fallbackNip?: string) {
  const valid =
    /^[a-f0-9]{128}$/i.test(signature) &&
    timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(mac(raw), "hex"),
    );
  const digest = hash(raw);
  if (!valid) {
    atomic(() => {
      run(
        sql`INSERT OR IGNORE INTO rail_webhooks VALUES(${"bad-" + digest},NULL,0,NULL,${digest},${now()},'rejected')`,
      );
      run(
        sql`DELETE FROM rail_webhooks WHERE hmac_valid=0 AND provider_event_id NOT IN (SELECT provider_event_id FROM rail_webhooks WHERE hmac_valid=0 ORDER BY received_at DESC LIMIT 100)`,
      );
    });
    ensure(false, "Invalid webhook signature", "UNAUTHORIZED", 401);
  }
  const { event, data } = JSON.parse(raw);
  ensure(
    Object.hasOwn(outcomes, event) &&
      typeof data?.transfer_code === "string" &&
      typeof data.reference === "string",
  );
  const to = outcomes[event as Outcome];
  const id = event + ":" + data.transfer_code;
  const result = atomic(() => {
    const payout = one(sql`SELECT * FROM payouts WHERE id=${data.reference}`);
    ensure(
      payout && payout.provider_transfer_code,
      "Transfer pending",
      "UNMATCHED_TRANSFER",
      409,
    );
    const c = String(payout.proof_code),
      p = read(c).payload;
    ensure(
      payout.provider_transfer_code === data.transfer_code &&
        data.amount === p.ngnAmountKobo &&
        data.currency === "NGN" &&
        data.domain === (demo ? "sandbox" : "test") &&
        data.status === event.split(".")[1],
      "Transfer mismatch",
      "MISMATCH",
      422,
    );
    if (one(sql`SELECT 1 FROM rail_webhooks WHERE provider_event_id=${id}`))
      return { duplicate: true };
    const nip = data.session?.id ?? data.nipSessionId ?? fallbackNip;
    const missing =
      to === "SETTLED" && (typeof nip !== "string" || !/^\d{30}$/.test(nip));
    const allowed = transitions[p.status].includes(to) && !missing;
    const reason = missing
      ? "missing session"
      : allowed
        ? "accepted"
        : "out of order";
    run(
      sql`INSERT OR IGNORE INTO rail_webhooks VALUES(${missing ? id + ":incomplete" : id},${event},1,${c},${digest},${now()},${reason})`,
    );
    if (allowed) {
      advance(
        c,
        to,
        "RAIL_WEBHOOK",
        to === "SETTLED" ? nip : id,
        to === "SETTLED" ? nip : null,
      );
      return { changed: c };
    }
    return { ignored: reason };
  });
  if (result.changed) bus.emit(result.changed);
  return {
    received: true,
    duplicate: result.duplicate,
    ignored: result.ignored,
  };
}
export async function receiveWebhook(raw: string, signature: string) {
  const valid =
    /^[a-f0-9]{128}$/i.test(signature) &&
    timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(mac(raw), "hex"),
    );
  if (!valid || demo) return receive(raw, signature);
  let fallbackNip: string | undefined;
  try {
    const parsed = JSON.parse(raw);
    const existing = parsed?.data?.session?.id ?? parsed?.data?.nipSessionId;
    if (
      parsed?.event === "transfer.success" &&
      typeof parsed?.data?.transfer_code === "string" &&
      (typeof existing !== "string" || !/^\d{30}$/.test(existing))
    ) {
      fallbackNip =
        (await fetchTransferSessionId(parsed.data.transfer_code)) ?? undefined;
    }
  } catch {
    // Let receive() emit standard SyntaxError handling.
  }
  return receive(raw, signature, fallbackNip);
}
export function dispatch(
  c: string,
  outcome: Outcome,
  allowSample = false,
) {
  ensure(demo, "Unavailable", "NOT_FOUND", 404);
  ensure(
    allowSample || !SAMPLE_CODES.includes(c as (typeof SAMPLE_CODES)[number]),
    "Sample receipts are read-only.",
    "SAMPLE_IMMUTABLE",
    403,
  );
  ensure(Object.hasOwn(outcomes, outcome));
  const row = one(sql`SELECT * FROM payouts WHERE proof_code=${c}`);
  ensure(
    row &&
      row.provider_transfer_code &&
      transitions[read(c).payload.status].includes(outcomes[outcome]),
    "Wait for the next payment stage.",
    "INVALID_STATE",
    409,
  );
  const id =
    outcome === "transfer.success"
      ? "000000" + Array.from({ length: 24 }, () => randomInt(10)).join("")
      : undefined;
  const raw = JSON.stringify({
    event: outcome,
    data: {
      domain: "sandbox",
      status: outcome.split(".")[1],
      transfer_code: row.provider_transfer_code,
      reference: row.id,
      amount: row.ngn_amount_kobo,
      currency: "NGN",
      session: { id },
    },
  });
  receive(raw, mac(raw));
  return { dispatched: true, webhookStatus: 200, nipSessionId: id };
}
