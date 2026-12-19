import { randomUUID } from "node:crypto";
import { cost, type Quote, type Payload } from "./model";
import {
  atomic,
  advance,
  code,
  demo,
  mode,
  hash,
  now,
  one,
  read,
  record,
  run,
  sql,
  transition,
  bus,
  SAMPLE_CODES,
} from "./store";
import { ensure, HttpError } from "./state-machine";
import { resolveBank, recipient, transfer } from "./rails/paystack";
import { dispatch } from "./webhook";
type Input = {
  bankCode: string;
  accountNumber: string;
  ngnAmountKobo: number;
  cryptoAsset: string;
};
type Send = Input & {
  idempotencyKey: string;
  quoteId: string;
  senderTxHash?: string;
};
type Locked = Quote & { recipientMaskedName: string };
const g = globalThis as typeof globalThis & {
  piikeActive?: Set<string>;
  piikePreparing?: boolean;
};
function fingerprint(b: Input) {
  ensure(
    typeof b.accountNumber === "string" &&
      /^\d{10}$/.test(b.accountNumber) &&
      typeof b.bankCode === "string" &&
      /^\d{2,9}$/.test(b.bankCode),
    "Enter a bank and 10 digits.",
    "INVALID_NUBAN",
  );
  ensure(
    Number.isSafeInteger(b.ngnAmountKobo) &&
      b.ngnAmountKobo >= 100000 &&
      b.ngnAmountKobo <= 500000000 &&
      b.cryptoAsset === "USDC",
    "Enter ₦1,000 to ₦5,000,000.",
  );
  return hash(
    [mode, b.bankCode, b.accountNumber, b.ngnAmountKobo, b.cryptoAsset].join(
      ":",
    ),
  );
}
export function pricing() {
  const rate = demo ? 154000 : Number(process.env.FX_RATE_KOBO);
  const fee = demo ? 15000 : Number(process.env.FEE_KOBO || 15000);
  ensure(
    Number.isSafeInteger(rate) &&
      rate > 0 &&
      Number.isSafeInteger(fee) &&
      fee >= 0,
    "Test pricing unavailable.",
    "RAIL_UNAVAILABLE",
    503,
  );
  return { fxRateKoboPerUsd: rate, feeKobo: fee };
}
function mask(name: string) {
  const words = name.trim().toUpperCase().split(/\s+/);
  return words.length > 1
    ? words[0] + " " + words.at(-1)![0] + "."
    : words[0][0] + ".";
}
export async function resolve(b: Input): Promise<Quote> {
  const f = fingerprint(b),
    { feeKobo, fxRateKoboPerUsd } = pricing();
  const person = await resolveBank(b.bankCode, b.accountNumber);
  const expires = Date.now() + 60000;
  const q = {
    ...person,
    quoteId: randomUUID(),
    fxRateKoboPerUsd,
    feeKobo,
    cryptoAmountUnits: cost(b.ngnAmountKobo, feeKobo, fxRateKoboPerUsd),
    quoteExpiresAt: new Date(expires).toISOString(),
  };
  const details = JSON.stringify({
    ...q,
    recipientMaskedName: mask(q.accountName),
  });
  run(sql`DELETE FROM quotes WHERE expires < ${Date.now() - 300000}`);
  run(sql`INSERT INTO quotes VALUES(${q.quoteId},${f},${details},${expires})`);
  return q;
}
function insert(
  b: Send,
  q: Locked,
  c: string,
  id: string,
  tx: string | null,
  rcp: string | null,
) {
  const at = now();
  const p: Payload = {
    proofCode: c,
    mode,
    version: 1,
    status: "INITIATED",
    ngnAmountKobo: b.ngnAmountKobo,
    cryptoAsset: "USDC",
    cryptoNetwork: "base-sepolia",
    cryptoTxHash: tx,
    cryptoAmountUnits: q.cryptoAmountUnits,
    recipientMaskedName: q.recipientMaskedName,
    recipientBankName: q.bankName,
    recipientLast4: b.accountNumber.slice(-4),
    nipSessionId: null,
    signedAt: at,
  };
  run(sql`INSERT INTO payouts(id,idempotency_key,fingerprint,proof_code,status,quote_id,ngn_amount_kobo,crypto_amount_units,crypto_tx_hash,recipient_account_hash,recipient_bank_code,recipient_code,created_at,updated_at)
 VALUES(${id},${b.idempotencyKey},${fingerprint(b)},${c},'INITIATED',${b.quoteId},${b.ngnAmountKobo},${q.cryptoAmountUnits},${tx},${hash(b.accountNumber)},${b.bankCode},${rcp},${at},${at})`);
  record(p, null, "BUYER_INITIATE", tx);
}
const active = (g.piikeActive ??= new Set<string>());
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
function processing(c: string, trf: string) {
  atomic(() => {
    run(
      sql`UPDATE payouts SET provider_transfer_code=${trf} WHERE proof_code=${c}`,
    );
    advance(c, "NAIRA_PROCESSING", "PAYOUT_API", trf);
  });
  bus.emit(c);
}
export async function watch(c: string) {
  if (active.has(c)) return;
  active.add(c);
  try {
    const row = one(sql`SELECT * FROM payouts WHERE proof_code=${c}`);
    if (!row) return;
    if (row.status === "INITIATED") {
      if (demo && !row.crypto_tx_hash) await delay(2400);
      else {
        const { confirmed, verifyPublicTx, hasRelayer } = await import(
          "./rails/base-sepolia"
        );
        let ok: boolean | undefined;
        for (let i = 0; i < 12; i++) {
          try {
            ok =
              !demo || hasRelayer()
                ? await confirmed(
                    row.crypto_tx_hash as `0x${string}`,
                    String(row.crypto_amount_units),
                  )
                : await verifyPublicTx(row.crypto_tx_hash as `0x${string}`);
            break;
          } catch {
            await delay(Math.min(2000 * 2 ** i, 60000));
          }
        }
        if (ok === undefined) return;
        if (!ok) {
          transition(c, "FAILED", "ONCHAIN_WATCHER");
          return;
        }
      }
      transition(
        c,
        "CRYPTO_CONFIRMED",
        "ONCHAIN_WATCHER",
        row.crypto_tx_hash as string | null,
      );
    }
    if (read(c).payload.status === "CRYPTO_CONFIRMED") {
      if (demo) await delay(2200);
      let ref: string;
      if (demo) ref = "DEMO_" + row.id;
      else {
        try {
          ref = await transfer(
            String(row.id),
            String(row.recipient_code),
            Number(row.ngn_amount_kobo),
          );
        } catch (err) {
          if (err instanceof HttpError && err.status >= 400 && err.status < 500) {
            transition(c, "FAILED", "PAYOUT_API");
            return;
          }
          throw err;
        }
      }
      processing(c, ref);
    }
  } catch {
    console.warn("Payment still pending", c);
  } finally {
    active.delete(c);
  }
}
export async function send(b: Send, origin: string) {
  const f = fingerprint(b);
  ensure(
    typeof b.idempotencyKey === "string" &&
      b.idempotencyKey.length > 0 &&
      b.idempotencyKey.length <= 128 &&
      typeof b.quoteId === "string",
  );
  const response = (proofCode: string, payoutId: string, replay: boolean) => {
    const receipt = read(proofCode);
    return {
      status: replay ? 200 : 201,
      body: {
        payoutId,
        proofCode,
        verifyUrl: origin + "/r/" + proofCode,
        status: receipt.payload.status,
        cryptoTxHash: receipt.payload.cryptoTxHash,
        explorerUrl: receipt.explorerUrl,
        receipt,
      },
    };
  };
  const existing = one(
    sql`SELECT * FROM payouts WHERE idempotency_key=${b.idempotencyKey}`,
  );
  if (existing) {
    ensure(
      existing.fingerprint === f && existing.quote_id === b.quoteId,
      "Request changed.",
      "IDEMPOTENCY_CONFLICT",
      409,
    );
    return response(String(existing.proof_code), String(existing.id), true);
  }
  const row = one(sql`SELECT * FROM quotes WHERE id=${b.quoteId}`);
  ensure(
    row && row.fingerprint === f,
    "Request a new quote.",
    "QUOTE_MISMATCH",
    409,
  );
  const valid = () =>
    ensure(
      Number(row.expires) > Date.now(),
      "Quote expired",
      "QUOTE_EXPIRED",
      409,
    );
  valid();
  ensure(
    !one(sql`SELECT 1 FROM payouts WHERE quote_id=${b.quoteId}`),
    "Quote already used.",
    "QUOTE_USED",
    409,
  );
  const q = JSON.parse(String(row.details)) as Locked;
  const c = code(),
    id = randomUUID();
  const senderTx = b.senderTxHash?.trim() || "";
  if (senderTx) {
    ensure(
      /^0x[a-fA-F0-9]{64}$/.test(senderTx),
      "Enter a valid Base Sepolia transaction hash.",
      "INVALID_TX_HASH",
      422,
    );
    const { verifyPublicTx } = await import("./rails/base-sepolia");
    const verified = await verifyPublicTx(senderTx as `0x${string}`).catch(
      () => false,
    );
    ensure(
      verified,
      "Base Sepolia USDC transfer not found for that hash.",
      "INVALID_TX_HASH",
      422,
    );
    valid();
    atomic(() => insert(b, q, c, id, senderTx.toLowerCase(), null));
  } else if (demo) {
    const relayerConfigured =
      /^0x[a-fA-F0-9]{64}$/.test(process.env.DEMO_RELAYER_PRIVATE_KEY || "") &&
      /^0x[a-fA-F0-9]{40}$/.test(process.env.BASE_SEPOLIA_RECEIVER || "");
    if (relayerConfigured) {
      const { hasRelayer, prepare } = await import("./rails/base-sepolia");
      if (hasRelayer()) {
        ensure(!g.piikePreparing, "Relayer busy. Retry shortly.", "BUSY", 409);
        g.piikePreparing = true;
        try {
          const prepared = await prepare(q.cryptoAmountUnits);
          valid();
          atomic(() => insert(b, q, c, id, prepared.hash, null));
          await prepared
            .send()
            .catch(() => console.warn("Uncertain broadcast", c));
        } finally {
          g.piikePreparing = false;
        }
      } else {
        atomic(() => insert(b, q, c, id, null, null));
      }
    } else {
      atomic(() => insert(b, q, c, id, null, null));
    }
  } else {
    ensure(!g.piikePreparing, "Relayer busy. Retry shortly.", "BUSY", 409);
    g.piikePreparing = true;
    try {
      const accountName =
        q.accountName ||
        (await resolveBank(b.bankCode, b.accountNumber)).accountName;
      ensure(mask(accountName) === q.recipientMaskedName);
      const rcp = await recipient(accountName, b.bankCode, b.accountNumber);
      const prepared = await (
        await import("./rails/base-sepolia")
      ).prepare(q.cryptoAmountUnits);
      valid();
      atomic(() => insert(b, q, c, id, prepared.hash, rcp));
      await prepared.send().catch(() => console.warn("Uncertain broadcast", c));
    } finally {
      g.piikePreparing = false;
    }
  }
  void watch(c);
  return response(c, id, false);
}
export function sample(c: string) {
  if (
    !demo ||
    !SAMPLE_CODES.includes(c as (typeof SAMPLE_CODES)[number]) ||
    one(sql`SELECT 1 FROM payouts WHERE proof_code=${c}`)
  )
    return;
  const b = {
    bankCode: "058",
    accountNumber: "0123456789",
    ngnAmountKobo: 4500000,
    cryptoAsset: "USDC",
    quoteId: randomUUID(),
    idempotencyKey: randomUUID(),
  };
  const q = {
    ...pricing(),
    quoteId: b.quoteId,
    bankName: "GTBank",
    accountName: "",
    recipientMaskedName: "ADAOBI O.",
    cryptoAmountUnits: cost(4500000, 15000, 154000),
    quoteExpiresAt: now(),
  };
  const id = randomUUID();
  atomic(() => {
    insert(b, q, c, id, null, null);
    advance(c, "CRYPTO_CONFIRMED", "ONCHAIN_WATCHER");
  });
  processing(c, "DEMO_" + id);
  dispatch(c, c === "PK-8492" ? "transfer.success" : "transfer.failed", true);
}
