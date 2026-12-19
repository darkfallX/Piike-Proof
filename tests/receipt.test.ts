import { test, expect, vi, afterEach } from "vitest";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { resolve, send, sample } from "../src/lib/payments";
import { db, keyPair, read, sql, one, transition, bus } from "../src/lib/store";
import { receive, mac, dispatch } from "../src/lib/webhook";
import { verifyReceipt, verifyBytes } from "../src/lib/verify";
import { cost, explorer } from "../src/lib/model";
const keys = generateKeyPairSync("ed25519");
process.env.PIIKE_ED25519_PRIVATE_KEY_HEX = Buffer.from(
  keys.privateKey.export({ format: "jwk" }).d!,
  "base64url",
).toString("hex");
process.env.PIIKE_ED25519_PUBLIC_KEY_HEX = Buffer.from(
  keys.publicKey.export({ format: "jwk" }).x!,
  "base64url",
).toString("hex");
process.env.DEMO_WEBHOOK_SECRET = randomBytes(32).toString("hex");
const input = {
  bankCode: "058",
  accountNumber: "0123456789",
  ngnAmountKobo: 4500000,
  cryptoAsset: "USDC",
};
async function resolved() {
  const q = await resolve(input);
  return { ...input, quoteId: q.quoteId, idempotencyKey: q.quoteId };
}
afterEach(() => vi.useRealTimers());
test("validates accounts and limits before quoting", async () => {
  expect(cost(4500000, 15000, 154000)).toBe("29318182");
  await expect(
    resolve({ ...input, ngnAmountKobo: 99999 }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    resolve({ ...input, accountNumber: "1111111111" }),
  ).rejects.toMatchObject({ status: 422 });
});
test("expired and changed quotes are rejected", async () => {
  vi.useFakeTimers();
  const b = await resolved();
  await expect(send({ ...b, ngnAmountKobo: 123000 }, "")).rejects.toMatchObject(
    { status: 409 },
  );
  vi.advanceTimersByTime(61000);
  await expect(send(b, "")).rejects.toMatchObject({ code: "QUOTE_EXPIRED" });
});
test("one payment per quote with retry safety, masking, authenticated transitions and reversal", async () => {
  vi.useFakeTimers();
  const b = await resolved(),
    first = await send(b, ""),
    second = await send(b, "");
  const { proofCode: c, payoutId } = first.body;
  expect(second.status).toBe(200);
  expect(second.body.payoutId).toBe(payoutId);
  expect(JSON.stringify(first.body)).not.toContain(input.accountNumber);
  expect(first.body.receipt.payload.recipientMaskedName).toBe("ADAOBI O.");
  expect(read(c).releaseGoodsAllowed).toBe(false);
  expect(() => transition(c, "SETTLED", "BUYER_INITIATE")).toThrow();
  await vi.advanceTimersByTimeAsync(2500);
  expect(read(c).payload.status).toBe("CRYPTO_CONFIRMED");
  expect(read(c).releaseGoodsAllowed).toBe(false);
  await vi.advanceTimersByTimeAsync(2500);
  expect(read(c).payload.status).toBe("NAIRA_PROCESSING");
  expect(read(c).releaseGoodsAllowed).toBe(false);
  const raw = (status: string, nip = "123456789012345678901234567890") =>
    JSON.stringify({
      event: "transfer." + status,
      data: {
        status,
        domain: "sandbox",
        currency: "NGN",
        amount: 4500000,
        reference: payoutId,
        transfer_code: "DEMO_" + payoutId,
        session: { id: nip },
      },
    });
  const notify = vi.fn();
  bus.on(c, notify);
  const success = raw("success");
  expect(() => receive(success, "0".repeat(128))).toThrow(
    "Invalid webhook signature",
  );
  expect(
    one(sql`select hmac_valid from rail_webhooks where hmac_valid=0`),
  ).toBeTruthy();
  expect(notify).not.toHaveBeenCalled();
  const bad = raw("success", "123");
  expect(receive(bad, mac(bad)).ignored).toBeTruthy();
  expect(read(c).payload.version).toBe(3);
  receive(success, mac(success));
  expect(receive(success, mac(success)).duplicate).toBe(true);
  expect(receive(raw("failed"), mac(raw("failed"))).ignored).toBeTruthy();
  expect(notify).toHaveBeenCalledTimes(1);
  expect(read(c).payload.version).toBe(4);
  expect(read(c).releaseGoodsAllowed).toBe(true);
  const settledEvent = read(c).events.find((e) => e.toStatus === "SETTLED");
  expect(settledEvent?.evidenceRef).toBe("123456789012345678901234567890");
  dispatch(c, "transfer.reversed");
  expect(read(c).payload).toMatchObject({
    version: 5,
    status: "REVERSED",
    nipSessionId: null,
  });
  expect(
    read(c).events.find((e) => e.toStatus === "SETTLED")?.evidenceRef,
  ).toBe("123456789012345678901234567890");
  expect(read(c).releaseGoodsAllowed).toBe(false);
  expect(() => db().exec("DELETE FROM receipt_events")).toThrow("append only");
});
test("sample receipts are immutable and explorer links require a real tx hash", () => {
  sample("PK-8492");
  expect(() => dispatch("PK-8492", "transfer.reversed")).toThrow(
    "Sample receipts are read-only.",
  );
  const settled = read("PK-8492").payload;
  expect(explorer(settled)).toBeNull();
  expect(
    explorer({ ...settled, cryptoTxHash: "0x" + "a".repeat(64) }),
  ).toBe("https://sepolia.basescan.org/tx/0x" + "a".repeat(64));
});
test("failed example has no settlement evidence", () => {
  sample("PK-000F");
  const r = read("PK-000F");
  expect(r.payload.status).toBe("FAILED");
  expect(r.releaseGoodsAllowed).toBe(false);
  expect(r.payload.nipSessionId).toBeNull();
});
test("rejects altered canonical JSON and display fields", async () => {
  sample("PK-8492");
  const r = read("PK-8492"),
    k = keyPair().info;
  expect(await verifyReceipt(r, k, "PK-8492")).toBe(true);
  expect(
    await verifyBytes(r.canonicalPayload.replace("4500000", "4500001"), r, k),
  ).toBe(false);
  r.payload.ngnAmountKobo++;
  expect(await verifyReceipt(r, k, "PK-8492")).toBe(false);
});
